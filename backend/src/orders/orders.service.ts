import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PhoneAccountsService } from '../auth/phone-accounts.service.js';
import { cartLineInclude, priceCart, type LineProblem, type PricedCart } from '../cart/cart-pricing.js';
import type { PolicySnapshot } from '../bookings/booking.mapper.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { geoOf } from '../common/point.js';
import { newReference } from '../common/reference.js';
import { money } from '../common/response.js';
import { DeliveryService } from '../delivery/delivery.service.js';
import type { OrderStatus, Prisma } from '../generated/prisma/client.js';
import type { NotificationEvent } from '../notifications/events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { canPayOnline, minutesFromNow } from '../payments/payment-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { orderInclude, toOrder, toOrderSummary, type OrderRow } from './order.mapper.js';
import { NEXT_ORDER_STATUSES, stockEffect } from './order-rules.js';
import { OrderingGate } from './ordering-gate.service.js';
import type { CreateOrderDto, OrderResponse, OrderSummaryResponse } from './orders.dto.js';

type Tx = Prisma.TransactionClient;
/** Orders waiting for the kitchen hold real stock, so one customer may not pile them up. */
const MAX_WAITING_PER_CUSTOMER = 3;

interface StatusChange {
  /** null: the system itself, such as a verified payment or a passed deadline. */
  changedById: string | null;
  note?: string;
  /** Only the payment ledger sets this, for PAYMENT_CONFIRMED. */
  isPayment?: true;
}

/** What the customer hears about. Payments have a message of their own. */
const MESSAGES: Partial<Record<OrderStatus, NotificationEvent>> = {
  ACCEPTED: 'order.accepted',
  OUT_FOR_DELIVERY: 'order.dispatched',
  DELIVERED: 'order.delivered',
  CANCELLED: 'order.cancelled',
};

const LINE_PROBLEMS: Record<LineProblem, string> = {
  UNAVAILABLE: 'is no longer on sale',
  OUT_OF_STOCK: 'is out of stock',
  NOT_ENOUGH_STOCK: 'is not in stock in that quantity',
  CANNOT_TRAVEL: 'cannot be sent to your PIN code',
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: DeliveryService,
    private readonly gate: OrderingGate,
    private readonly phones: PhoneAccountsService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Turns the customer's cart into an order: everything the cart showed is checked again here. */
  async create(customerId: string, dto: CreateOrderDto): Promise<OrderResponse> {
    const repeatKey = { customerId_idempotencyKey: { customerId, idempotencyKey: dto.idempotencyKey } };
    // A repeat must get its answer even if ordering has closed since.
    const repeat = await this.prisma.snackOrder.findUnique({ where: repeatKey, include: orderInclude });
    if (repeat) return toOrder(repeat);

    const settings = await this.gate.assertOpen();
    await this.phones.assertProven(customerId);
    // Before the transaction, because it may wait for the maps provider.
    const point = geoOf(dto.address);
    const destination = await this.delivery.locate(dto.address.pincode, point ?? dto.address.placeId);
    if (destination.status !== 'READY') {
      const message =
        destination.status === 'DISTANCE_UNKNOWN' && destination.isTemporary
          ? 'We cannot work out the delivery right now. Please try again in a few minutes, or contact us.'
          : 'We cannot take online orders for this address. Please contact us.';
      throw new ConflictException({ code: 'CANNOT_DELIVER', message });
    }

    const order = await this.prisma.$transaction(async (tx) => {
      // One order at a time per customer: makes repeats and the limit exact.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`order:${customerId}`}))`;
      const existing = await tx.snackOrder.findUnique({ where: repeatKey, include: orderInclude });
      if (existing) return existing;

      const waiting = await tx.snackOrder.count({ where: { customerId, status: 'PLACED' } });
      if (waiting >= MAX_WAITING_PER_CUSTOMER) {
        throw new ConflictException({ code: 'TOO_MANY_WAITING', message: `You already have ${waiting} orders waiting for us. Please wait for our reply, or cancel one.` });
      }

      const cart = await tx.cart.findUnique({ where: { userId: customerId }, include: { items: { include: cartLineInclude, orderBy: { createdAt: 'asc' } } } });
      if (!cart?.items.length) throw new ConflictException({ code: 'CART_EMPTY', message: 'Your cart is empty.' });
      // The place must be the one the cart has checked. A point needs no such check: the distance to it was worked out above, and the total must match.
      if (cart.pincode !== dto.address.pincode || (!point && cart.placeId !== (dto.address.placeId ?? null))) {
        throw new ConflictException({ code: 'PINCODE_CHANGED', message: 'The delivery address of your cart has changed. Please review your cart.' });
      }
      const priced = priceCart(cart.items, destination);
      const charge = this.assertOrderable(priced);
      if (money(priced.total) !== dto.expectedTotal) {
        throw new ConflictException({ code: 'PRICE_CHANGED', message: 'The price has changed since you saw it. Please review the new total.' });
      }
      await this.reserve(tx, priced);

      const { contact, address } = dto;
      const created = await tx.snackOrder.create({
        data: {
          orderNumber: newReference('ZS'),
          customerId,
          holdExpiresAt: canPayOnline(settings, this.env) ? minutesFromNow(settings['payments.holdMinutes']) : null,
          idempotencyKey: dto.idempotencyKey,
          contactName: contact.name,
          contactPhone: contact.phone,
          contactEmail: contact.email,
          addressLine: address.addressLine,
          landmark: address.landmark,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
          placeId: address.placeId,
          latitude: address.latitude,
          longitude: address.longitude,
          deliveryInstructions: dto.instructions,
          deliveryZoneId: destination.zone.id,
          distanceKm: destination.km,
          subtotal: priced.subtotal,
          deliveryCharge: charge,
          totalAmount: priced.total,
          policySnapshot: { cancellationPolicy: settings['snacks.cancellationPolicy'] } satisfies PolicySnapshot,
          items: {
            create: priced.lines.map(({ line, lineTotal, packaging }) => ({
              variantId: line.variantId,
              productName: line.variant.product.name,
              variantLabel: line.variant.label,
              packaging: packaging!, // assertOrderable refused lines without one
              unitPrice: line.variant.price,
              quantity: line.quantity,
              lineTotal,
            })),
          },
          statusUpdates: { create: { status: 'PLACED' } },
        },
        include: orderInclude,
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.customerProfile.updateMany({ where: { userId: customerId, fullName: null }, data: { fullName: contact.name } });
      await this.notifications.queue(tx, 'order.received', { orderId: created.id });
      // Someone who still has to pay may never do so: staff hear of it with the payment.
      if (!created.holdExpiresAt) await this.notifications.queue(tx, 'staff.order', { orderId: created.id });
      return created;
    });
    return toOrder(order);
  }

  async listMine(customerId: string): Promise<OrderSummaryResponse[]> {
    const orders = await this.prisma.snackOrder.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 100, include: { items: true } });
    return orders.map(toOrderSummary);
  }

  async getMine(customerId: string, orderNumber: string): Promise<OrderResponse> {
    return toOrder(await this.find({ customerId, orderNumber }));
  }

  /** Customers may cancel until the kitchen accepts. After that the cancellation policy applies. */
  async cancelMine(customerId: string, orderNumber: string): Promise<OrderResponse> {
    const order = await this.find({ customerId, orderNumber });
    if (order.status !== 'PLACED') {
      throw new ConflictException({ code: 'CANNOT_CANCEL', message: 'This order can no longer be cancelled online. Please contact us.' });
    }
    return toOrder(await this.changeStatus(order, 'CANCELLED', { changedById: customerId, note: 'Cancelled by customer' }));
  }

  async find(where: { orderNumber: string; customerId?: string }): Promise<OrderRow> {
    const order = await this.prisma.snackOrder.findFirst({ where, include: orderInclude });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'We could not find this order.' });
    return order;
  }

  async changeStatus(order: OrderRow, status: OrderStatus, change: StatusChange): Promise<OrderRow> {
    await this.prisma.$transaction((tx) => this.applyStatus(tx, order, status, change));
    return this.find({ orderNumber: order.orderNumber });
  }

  /** The single path for every status change: checks it, keeps the stock right and records the timeline. */
  async applyStatus(tx: Tx, order: OrderRow, status: OrderStatus, { changedById, note, isPayment }: StatusChange): Promise<void> {
    const isAllowed = isPayment ? order.status === 'PLACED' && status === 'PAYMENT_CONFIRMED' : NEXT_ORDER_STATUSES[order.status].includes(status);
    if (!isAllowed) {
      throw new ConflictException({ code: 'STATUS_NOT_ALLOWED', message: `An order that is ${order.status} cannot become ${status}.` });
    }
    const now = new Date();
    const { count } = await tx.snackOrder.updateMany({
      where: { id: order.id, status: order.status },
      data: {
        status,
        holdExpiresAt: null,
        ...(status === 'DELIVERED' && { deliveredAt: now }),
        ...(status === 'CANCELLED' && { cancelledAt: now, cancellationReason: note, stockReleasedAt: now }),
      },
    });
    if (count === 0) throw new ConflictException({ code: 'STATUS_CHANGED', message: 'Someone else has just updated this order. Please reload it.' });
    // The status check above lets this run once per order.
    const effect = stockEffect(status);
    if (effect) {
      for (const { variantId, quantity } of inLockOrder(order.items)) {
        if (!variantId) continue;
        await tx.inventory.update({
          where: { variantId },
          data: { reserved: { decrement: quantity }, ...(effect === 'SHIP' && { quantity: { decrement: quantity } }) },
        });
      }
    }
    await tx.deliveryStatusUpdate.create({ data: { orderId: order.id, status, note, changedById } });
    const event = MESSAGES[status];
    if (event) await this.notifications.queue(tx, event, { orderId: order.id }, { note });
    if (isPayment && changedById === null) await this.notifications.queue(tx, 'staff.order', { orderId: order.id });
  }

  private assertOrderable({ lines, charge, shortBy }: PricedCart): Prisma.Decimal {
    const bad = lines.find((line) => line.problem);
    if (bad?.problem) {
      const { product, label } = bad.line.variant;
      throw new ConflictException({ code: `ITEM_${bad.problem}`, message: `${product.name}, ${label}, ${LINE_PROBLEMS[bad.problem]}. Please review your cart.` });
    }
    if (!shortBy.isZero()) {
      throw new ConflictException({ code: 'BELOW_MINIMUM', message: `Please add snacks for ₹${money(shortBy)} more to reach the minimum order.` });
    }
    if (charge === null) throw new ConflictException({ code: 'CANNOT_DELIVER', message: 'We cannot take online orders for this PIN code. Please contact us.' });
    return charge;
  }

  /**
   * Takes stock or fails. The condition sits in the UPDATE itself, which locks the row,
   * so two customers can never both get the last pack.
   */
  private async reserve(tx: Tx, { lines }: PricedCart): Promise<void> {
    for (const { variantId, quantity, variant } of inLockOrder(lines.map(({ line }) => line))) {
      const reserved = await tx.$executeRaw`
        UPDATE inventory SET reserved = reserved + ${quantity}, updated_at = now()
        WHERE variant_id = ${variantId}::uuid AND quantity - reserved >= ${quantity}`;
      if (reserved === 0) {
        throw new ConflictException({ code: 'ITEM_NOT_ENOUGH_STOCK', message: `${variant.product.name}, ${variant.label}, has just sold out in that quantity. Please review your cart.` });
      }
    }
  }
}

/** Always the same order, so that two orders for the same packs wait for each other instead of deadlocking. */
const inLockOrder = <T extends { variantId: string | null }>(items: T[]) => items.toSorted((a, b) => ((a.variantId ?? '') < (b.variantId ?? '') ? -1 : 1));
