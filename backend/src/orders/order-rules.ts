import type { OrderStatus, Prisma } from '../generated/prisma/client.js';

/** Where staff may move an order next. PLACED → PAYMENT_CONFIRMED is missing on purpose: only a payment makes it. */
export const NEXT_ORDER_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  PAYMENT_CONFIRMED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

/** Packs stay reserved until they leave the kitchen; then they leave the stock, or on cancelling go back on sale. */
export const stockEffect = (status: OrderStatus): 'SHIP' | 'RELEASE' | null =>
  status === 'OUT_FOR_DELIVERY' ? 'SHIP' : status === 'CANCELLED' ? 'RELEASE' : null;

/** Paid, or ordered while online payment is off. An order still waiting for its payment is not staff's turn yet. */
export const WAITING_FOR_STAFF = { OR: [{ status: 'PAYMENT_CONFIRMED' }, { status: 'PLACED', holdExpiresAt: null }] } satisfies Prisma.SnackOrderWhereInput;
