import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import type { AuthRequest } from '../auth/access.js';
import { image, money } from '../common/response.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { DeliveryService } from '../delivery/delivery.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { OrderingGate } from '../orders/ordering-gate.service.js';
import { PlacesService } from '../places/places.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { inStock } from '../snacks/snacks.service.js';
import type { CartResponse, ReorderResponse, SetPincodeDto } from './cart.dto.js';
import { cartLineInclude, isOnSale, priceCart } from './cart-pricing.js';

const GUEST_LIFETIME = 30 * 24 * 3_600_000;
const MAX_LINES = 50;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** One cart per customer, or per browser until they sign in. Prices are never stored in it. */
@Injectable()
export class CartService {
  private readonly cookieName: string;
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: DeliveryService,
    private readonly gate: OrderingGate,
    private readonly places: PlacesService,
    @Inject(ENV) env: Env,
  ) {
    const secure = env.NODE_ENV === 'production';
    this.cookieName = secure ? '__Host-zk_cart' : 'zk_cart';
    this.cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
  }

  async view(req: AuthRequest, res: Response): Promise<CartResponse> {
    const where = await this.locate(req, res);
    const [cart, isOpen] = await Promise.all([
      where && this.prisma.cart.findUnique({ where, include: { items: { include: cartLineInclude, orderBy: { createdAt: 'asc' } } } }),
      this.gate.isOpen(),
    ]);
    const destination = cart?.pincode ? await this.delivery.locate(cart.pincode, cart.placeId) : null;
    const priced = priceCart(cart?.items ?? [], destination);
    const zone = destination && 'zone' in destination ? destination.zone : null;
    return {
      isOpen,
      items: priced.lines.map(({ line, lineTotal, available, problem }) => {
        const { product, ...variant } = line.variant;
        return {
          variantId: variant.id,
          productSlug: product.slug,
          name: product.name,
          pack: variant.label,
          image: image(product.images[0]?.url ?? null, product.images[0]?.alt ?? product.name),
          unitPrice: money(variant.price),
          quantity: line.quantity,
          lineTotal: money(lineTotal),
          available,
          problem,
        };
      }),
      itemCount: priced.lines.reduce((sum, { line }) => sum + line.quantity, 0),
      subtotal: money(priced.subtotal),
      delivery: destination && {
        pincode: destination.pincode,
        placeId: cart?.placeId ?? null,
        status: destination.status,
        distanceKm: 'km' in destination ? destination.km.toNumber() : null,
        allowedPackaging: zone?.allowedPackaging ?? [],
        charge: priced.charge && money(priced.charge),
        freeAbove: zone?.freeAboveAmount ? money(zone.freeAboveAmount) : null,
        minOrder: zone?.minOrderAmount ? money(zone.minOrderAmount) : null,
        shortBy: money(priced.shortBy),
      },
      total: money(priced.total),
      canCheckout: isOpen && priced.canCheckout,
    };
  }

  async add(req: AuthRequest, res: Response, variantId: string, quantity: number): Promise<CartResponse> {
    const cartId = await this.open(req, res);
    const line = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } } });
    await this.save(cartId, variantId, (line?.quantity ?? 0) + quantity);
    return this.view(req, res);
  }

  async setQuantity(req: AuthRequest, res: Response, variantId: string, quantity: number): Promise<CartResponse> {
    const cartId = await this.open(req, res);
    if (quantity === 0) await this.prisma.cartItem.deleteMany({ where: { cartId, variantId } });
    else await this.save(cartId, variantId, quantity);
    return this.view(req, res);
  }

  async setDestination(req: AuthRequest, res: Response, { pincode, placeId }: SetPincodeDto): Promise<CartResponse> {
    const id = await this.open(req, res);
    // A place that cannot be confirmed to lie in the PIN code is dropped, and the PIN code decides alone.
    const confirmed = placeId && (await this.places.isIn(placeId, pincode)) ? placeId : null;
    await this.prisma.cart.update({ where: { id }, data: { pincode, placeId: confirmed } });
    return this.view(req, res);
  }

  /** Puts an earlier order's items in the cart at today's prices, as far as they can still be had. */
  async reorder(req: AuthRequest, res: Response, customerId: string, orderNumber: string): Promise<ReorderResponse> {
    await this.gate.assertOpen();
    const order = await this.prisma.snackOrder.findFirst({ where: { orderNumber, customerId }, include: { items: true } });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'We could not find this order.' });
    const cartId = await this.open(req, res);
    const skipped: string[] = [];
    for (const { variantId, quantity, productName, variantLabel } of order.items) {
      const inCart = variantId ? await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } } }) : null;
      try {
        if (!variantId) throw new NotFoundException();
        // Never less than what is there already, and not added twice when pressed twice.
        await this.save(cartId, variantId, Math.max(quantity, inCart?.quantity ?? 0));
      } catch (error) {
        if (!(error instanceof NotFoundException || error instanceof ConflictException)) throw error;
        skipped.push(`${productName}, ${variantLabel}`);
      }
    }
    return { cart: await this.view(req, res), skipped };
  }

  private async save(cartId: string, variantId: string, quantity: number): Promise<void> {
    await this.gate.assertOpen();
    const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId }, include: cartLineInclude.variant.include });
    if (!variant || !isOnSale({ variant })) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This snack is no longer available.' });
    const available = inStock(variant.inventory);
    if (available < quantity) {
      throw new ConflictException({
        code: 'NOT_ENOUGH_STOCK',
        message: available > 0 ? `Only ${available} of ${variant.product.name}, ${variant.label}, can be ordered now.` : `${variant.product.name}, ${variant.label}, is out of stock.`,
      });
    }
    const others = await this.prisma.cartItem.count({ where: { cartId, variantId: { not: variantId } } });
    if (others >= MAX_LINES) throw new ConflictException({ code: 'CART_FULL', message: `A cart holds up to ${MAX_LINES} different items.` });
    await this.prisma.cartItem.upsert({ where: { cartId_variantId: { cartId, variantId } }, create: { cartId, variantId, quantity }, update: { quantity } });
    await this.prisma.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } });
  }

  /** The visitor's cart, created if this is their first change. */
  private async open(req: AuthRequest, res: Response): Promise<string> {
    const where = await this.locate(req, res);
    const existing = where && (await this.prisma.cart.findUnique({ where }));
    if (existing) return existing.id;
    if (req.user) {
      const userId = req.user.id;
      return (await this.prisma.cart.upsert({ where: { userId }, create: { userId }, update: {} })).id;
    }
    await this.prisma.cart.deleteMany({ where: { userId: null, updatedAt: { lt: new Date(Date.now() - GUEST_LIFETIME) } } });
    const token = randomBytes(32).toString('base64url');
    const cart = await this.prisma.cart.create({ data: { guestTokenHash: hash(token) } });
    res.cookie(this.cookieName, token, { ...this.cookieOptions, maxAge: GUEST_LIFETIME });
    // So that the answer to this same request finds the new cart.
    (req.cookies as Record<string, unknown>)[this.cookieName] = token;
    return cart.id;
  }

  /** Where to find the cart. Signing in moves what the browser had collected into the account. */
  private async locate(req: AuthRequest, res: Response): Promise<Prisma.CartWhereUniqueInput | undefined> {
    const token = this.readToken(req);
    if (!req.user) return token ? { guestTokenHash: hash(token) } : undefined;
    if (token) {
      await this.merge(hash(token), req.user.id);
      res.clearCookie(this.cookieName, this.cookieOptions);
    }
    return { userId: req.user.id };
  }

  private async merge(guestTokenHash: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // The lock lets one of several simultaneous requests do this; the others find nothing left.
      const [guest] = await tx.$queryRaw<{ id: string; pincode: string | null; placeId: string | null }[]>`
        SELECT id, pincode, place_id AS "placeId" FROM carts WHERE guest_token_hash = ${guestTokenHash} FOR UPDATE`;
      if (!guest) return;
      const pincode = guest.pincode ? { pincode: guest.pincode, placeId: guest.placeId } : {};
      const { id } = await tx.cart.upsert({ where: { userId }, create: { userId, ...pincode }, update: pincode });
      await tx.$executeRaw`
        INSERT INTO cart_items (id, cart_id, variant_id, quantity)
        SELECT gen_random_uuid(), ${id}::uuid, variant_id, quantity FROM cart_items WHERE cart_id = ${guest.id}::uuid
        ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = LEAST(1000, cart_items.quantity + EXCLUDED.quantity)`;
      await tx.cart.delete({ where: { id: guest.id } });
    });
  }

  private readToken(req: Request): string | undefined {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[this.cookieName];
    return typeof value === 'string' ? value : undefined;
  }
}
