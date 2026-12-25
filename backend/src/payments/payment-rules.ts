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

/** What a customer can pay online now for a booking: first the advance, after confirmation the rest. */
export function bookingDue(b: { status: BookingStatus; totalAmount: Prisma.Decimal; advanceAmount: Prisma.Decimal; amountPaid: Prisma.Decimal }): Due | null {
  if (b.status === 'AWAITING_PAYMENT') return positive('BOOKING_ADVANCE', b.advanceAmount.sub(b.amountPaid));
  if (BALANCE_CAN_BE_PAID.includes(b.status)) return positive('BOOKING_BALANCE', b.totalAmount.sub(b.amountPaid));
  return null;
}

/** Snack orders are paid in full, once. */
export function orderDue(o: { status: OrderStatus; totalAmount: Prisma.Decimal; amountPaid: Prisma.Decimal }): Due | null {
  return ORDER_CAN_BE_PAID.includes(o.status) && o.amountPaid.isZero() ? positive('ORDER_FULL', o.totalAmount) : null;
}

const positive = (purpose: PaymentPurpose, amount: Prisma.Decimal): Due | null => (amount.gt(0) ? { purpose, amount } : null);
