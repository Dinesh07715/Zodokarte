import type { Env } from '../config/env.js';
import type { BookingStatus, OrderStatus, PaymentPurpose, Prisma } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';

/** Customers can pay online: the owner allows it and a provider is connected. */
export const canPayOnline = (settings: AllSettings, env: Env): boolean => settings['payments.onlineEnabled'] && env.PAYMENT_PROVIDER !== 'none';

export const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

export interface Due {
  purpose: PaymentPurpose;
  amount: Prisma.Decimal;
}

const BALANCE_CAN_BE_PAID: BookingStatus[] = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY'];
const ORDER_CAN_BE_PAID: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH', 'OUT_FOR_DELIVERY'];

type Amounts = { totalAmount: Prisma.Decimal; advanceAmount: Prisma.Decimal };
/** New bookings are paid in full at once. Older ones were made with an advance, and keep it. */
export const isPaidInFull = ({ totalAmount, advanceAmount }: Amounts): boolean => advanceAmount.gte(totalAmount);

/** As customers and staff see it. A full booking amount is stored as BOOKING_ADVANCE, being what confirms the booking. */
export const SHOWN_PURPOSES = ['BOOKING_FULL', 'BOOKING_ADVANCE', 'BOOKING_BALANCE', 'ORDER_FULL'] as const;
export type ShownPurpose = (typeof SHOWN_PURPOSES)[number];
export const shownPurpose = (purpose: PaymentPurpose, booking: Amounts | null): ShownPurpose => (booking && isPaidInFull(booking) ? 'BOOKING_FULL' : purpose);

/** What a customer can pay online now for a booking: all of it. For older ones first the advance, after confirmation the rest. */
export function bookingDue(b: { status: BookingStatus; totalAmount: Prisma.Decimal; advanceAmount: Prisma.Decimal; amountPaid: Prisma.Decimal }): Due | null {
  if (b.status === 'AWAITING_PAYMENT') return positive('BOOKING_ADVANCE', b.advanceAmount.sub(b.amountPaid));
  if (BALANCE_CAN_BE_PAID.includes(b.status)) return positive(isPaidInFull(b) ? 'BOOKING_ADVANCE' : 'BOOKING_BALANCE', b.totalAmount.sub(b.amountPaid));
  return null;
}

/** Snack orders are paid in full, once. */
export function orderDue(o: { status: OrderStatus; totalAmount: Prisma.Decimal; amountPaid: Prisma.Decimal }): Due | null {
  return ORDER_CAN_BE_PAID.includes(o.status) && o.amountPaid.isZero() ? positive('ORDER_FULL', o.totalAmount) : null;
}

const positive = (purpose: PaymentPurpose, amount: Prisma.Decimal): Due | null => (amount.gt(0) ? { purpose, amount } : null);
