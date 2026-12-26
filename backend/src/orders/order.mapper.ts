import type { PolicySnapshot } from '../bookings/booking.mapper.js';
import { money } from '../common/response.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { OrderResponse, OrderSummaryResponse } from './orders.dto.js';

export const orderInclude = {
  items: { orderBy: { id: 'asc' } },
  statusUpdates: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.SnackOrderInclude;
export type OrderRow = Prisma.SnackOrderGetPayload<{ include: typeof orderInclude }>;

export const toOrderSummary = (order: Omit<OrderRow, 'statusUpdates'>): OrderSummaryResponse => ({
  orderNumber: order.orderNumber,
  status: order.status,
  placedAt: order.createdAt.toISOString(),
  itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
  totalAmount: money(order.totalAmount),
});

export const toOrder = (order: OrderRow): OrderResponse => ({
  ...toOrderSummary(order),
  contact: { name: order.contactName, phone: order.contactPhone, email: order.contactEmail ?? undefined },
  address: { addressLine: order.addressLine, landmark: order.landmark ?? undefined, city: order.city, state: order.state ?? undefined, pincode: order.pincode, placeId: order.placeId ?? undefined, latitude: order.latitude?.toNumber(), longitude: order.longitude?.toNumber() },
  instructions: order.deliveryInstructions,
  distanceKm: order.distanceKm?.toNumber() ?? null,
  items: order.items.map((item) => ({
    name: item.productName,
    pack: item.variantLabel,
    packaging: item.packaging,
    unitPrice: money(item.unitPrice),
    quantity: item.quantity,
    lineTotal: money(item.lineTotal),
  })),
  subtotal: money(order.subtotal),
  deliveryCharge: money(order.deliveryCharge),
  amountPaid: money(order.amountPaid),
  balanceAmount: money(order.totalAmount.sub(order.amountPaid)),
  cancellationPolicy: (order.policySnapshot as PolicySnapshot).cancellationPolicy,
  cancellationReason: order.cancellationReason,
  timeline: order.statusUpdates.map((update) => ({ status: update.status, note: update.note, at: update.createdAt.toISOString() })),
  canCancel: order.status === 'PLACED',
});
