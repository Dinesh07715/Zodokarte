import { z } from "zod";
import { PACKAGINGS } from "@/features/snacks/schemas";

export const ORDER_STATUSES = ["PLACED", "PAYMENT_CONFIRMED", "ACCEPTED", "PREPARING", "READY_FOR_DISPATCH", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;
const status = z.enum(ORDER_STATUSES);
export type OrderStatus = z.output<typeof status>;
export const ORDER_STATUS_NAMES: Record<OrderStatus, string> = {
  PLACED: "Waiting for us to accept",
  PAYMENT_CONFIRMED: "Paid",
  ACCEPTED: "Accepted",
  PREPARING: "Being prepared",
  READY_FOR_DISPATCH: "Packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const orderSummary = z.object({ orderNumber: z.string(), status, placedAt: z.string(), itemCount: z.number(), totalAmount: z.string(), amountPaid: z.string().optional() });
export const order = orderSummary.extend({
  contact: z.object({ name: z.string(), phone: z.string(), email: z.string().optional() }),
  address: z.object({ addressLine: z.string(), landmark: z.string().optional(), city: z.string(), state: z.string().optional(), pincode: z.string(), placeId: z.string().optional(), latitude: z.number().optional(), longitude: z.number().optional() }),
  instructions: z.string().nullable(),
  distanceKm: z.number().nullable(),
  items: z.array(z.object({ name: z.string(), pack: z.string(), packaging: z.enum(PACKAGINGS), unitPrice: z.string(), quantity: z.number(), lineTotal: z.string() })),
  subtotal: z.string(),
  deliveryCharge: z.string(),
  amountPaid: z.string(),
  balanceAmount: z.string(),
  cancellationPolicy: z.string(),
  cancellationReason: z.string().nullable(),
  timeline: z.array(z.object({ status, note: z.string().nullable(), at: z.string() })),
  canCancel: z.boolean(),
});
export type Order = z.output<typeof order>;
