import type { Destination } from '../delivery/delivery.service.js';
import { deliveryCharge, packagingFor } from '../delivery/delivery-rules.js';
import { Prisma, type PackagingType } from '../generated/prisma/client.js';
import { inStock } from '../snacks/snacks.service.js';

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export const cartLineInclude = {
  variant: {
    include: { inventory: true, product: { include: { category: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 } } } },
  },
} satisfies Prisma.CartItemInclude;
export type CartLine = Prisma.CartItemGetPayload<{ include: typeof cartLineInclude }>;

export type LineProblem = 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'NOT_ENOUGH_STOCK' | 'CANNOT_TRAVEL';

export interface PricedLine {
  line: CartLine;
  lineTotal: Decimal;
  available: number;
  problem: LineProblem | null;
  packaging: PackagingType | null;
}
export interface PricedCart {
  lines: PricedLine[];
  subtotal: Decimal;
  /** null: not known, because there is no usable destination. */
  charge: Decimal | null;
  /** How much more must be bought to reach the zone's minimum. */
  shortBy: Decimal;
  total: Decimal;
  canCheckout: boolean;
}

export function isOnSale({ variant }: Pick<CartLine, 'variant'>): boolean {
  const { product } = variant;
  return variant.isActive && !variant.deletedAt && product.status === 'ACTIVE' && !product.deletedAt && (product.category?.isActive ?? true);
}

/** The only place where a snack order's price is worked out: once to show the cart, again to place the order. */
export function priceCart(items: CartLine[], destination: Destination | null): PricedCart {
  const zone = destination?.status === 'READY' || destination?.status === 'NOT_CONFIGURED' ? destination.zone : null;
  const lines = items.map((line): PricedLine => {
    const available = Math.max(0, inStock(line.variant.inventory));
    const packaging = zone ? (packagingFor(line.variant.product.packagingOptions, zone.allowedPackaging) ?? null) : null;
    let problem: LineProblem | null = null;
    if (!isOnSale(line)) problem = 'UNAVAILABLE';
    else if (available === 0) problem = 'OUT_OF_STOCK';
    else if (available < line.quantity) problem = 'NOT_ENOUGH_STOCK';
    else if (zone && !packaging) problem = 'CANNOT_TRAVEL';
    return { line, available, packaging, problem, lineTotal: line.variant.price.mul(line.quantity) };
  });
  const subtotal = lines.reduce((sum, line) => sum.add(line.lineTotal), new Decimal(0));
  const ready = destination?.status === 'READY' && lines.length > 0 ? destination : null;
  const charge = ready ? deliveryCharge(ready.zone, ready.km, subtotal) : null;
  const shortBy = ready ? Decimal.max(0, ready.zone.minOrderAmount.sub(subtotal)) : new Decimal(0);
  return {
    lines,
    subtotal,
    charge,
    shortBy,
    total: subtotal.add(charge ?? 0),
    canCheckout: charge !== null && shortBy.isZero() && lines.every((line) => line.problem === null),
  };
}
