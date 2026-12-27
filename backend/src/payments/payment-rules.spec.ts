import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { bookingDue, shownPurpose } from './payment-rules.js';

const D = (amount: number) => new Prisma.Decimal(amount);
const booking = (status: 'PENDING' | 'AWAITING_PAYMENT' | 'CONFIRMED' | 'CANCELLED', advance: number, paid = 0) => ({ status, totalAmount: D(1000), advanceAmount: D(advance), amountPaid: D(paid) });

describe('what is due for a booking', () => {
  it('is all of it, under one purpose, so that no second request is opened when it is confirmed unpaid', () => {
    expect(bookingDue(booking('PENDING', 1000))).toBeNull();
    for (const status of ['AWAITING_PAYMENT', 'CONFIRMED'] as const) expect(bookingDue(booking(status, 1000))).toEqual({ purpose: 'BOOKING_ADVANCE', amount: D(1000) });
    expect(bookingDue(booking('AWAITING_PAYMENT', 1000, 400))).toEqual({ purpose: 'BOOKING_ADVANCE', amount: D(600) });
    expect(bookingDue(booking('CONFIRMED', 1000, 1000))).toBeNull();
    expect(bookingDue(booking('CANCELLED', 1000))).toBeNull();
  });

  it('is still the advance and then the balance for older bookings', () => {
    expect(bookingDue(booking('AWAITING_PAYMENT', 250))).toEqual({ purpose: 'BOOKING_ADVANCE', amount: D(250) });
    expect(bookingDue(booking('CONFIRMED', 250, 250))).toEqual({ purpose: 'BOOKING_BALANCE', amount: D(750) });
  });

  it('is named after what was agreed', () => {
    expect(shownPurpose('BOOKING_ADVANCE', booking('CONFIRMED', 1000))).toBe('BOOKING_FULL');
    expect(shownPurpose('BOOKING_ADVANCE', booking('CONFIRMED', 250))).toBe('BOOKING_ADVANCE');
    expect(shownPurpose('ORDER_FULL', null)).toBe('ORDER_FULL');
  });
});
