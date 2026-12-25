import { describe, expect, it } from 'vitest';
import type { Destination } from '../delivery/delivery.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { priceCart, type CartLine } from './cart-pricing.js';

const d = (n: number | string) => new Prisma.Decimal(n);
const line = (over: { price?: string; quantity?: number; stock?: number; reserved?: number; status?: string; packaging?: string[]; category?: object } = {}) =>
  ({
    quantity: over.quantity ?? 1,
    variant: {
      isActive: true, deletedAt: null, price: d(over.price ?? '110.10'),
      inventory: { quantity: over.stock ?? 10, reserved: over.reserved ?? 0 },
      product: { status: over.status ?? 'ACTIVE', deletedAt: null, category: over.category ?? null, packagingOptions: over.packaging ?? ['TRAVEL_SAFE'] },
    },
  }) as unknown as CartLine;
const ready = (more: object = {}) =>
  ({ status: 'READY', pincode: '500001', km: d(10), zone: { allowedPackaging: ['FRESH', 'TRAVEL_SAFE'], baseCharge: d(40), perKmCharge: d(2), freeAboveAmount: null, minOrderAmount: d(100), ...more } }) as unknown as Destination;

describe('priceCart', () => {
  it('adds exact amounts and the delivery charge', () => {
    const cart = priceCart([line({ quantity: 3 }), line({ price: '0.10' })], ready());
    expect([cart.subtotal, cart.charge, cart.total].map((v) => v?.toFixed(2))).toEqual(['330.40', '60.00', '390.40']);
    expect(cart.canCheckout).toBe(true);
  });

  it('says how much is missing to the minimum order', () => {
    const cart = priceCart([line({ price: '60' })], ready());
    expect(cart.shortBy.toFixed(2)).toBe('40.00');
    expect(cart.canCheckout).toBe(false);
  });

  it.each([
    ['UNAVAILABLE', line({ status: 'DRAFT' })],
    ['UNAVAILABLE', line({ category: { isActive: false } })],
    ['OUT_OF_STOCK', line({ stock: 4, reserved: 4 })],
    ['NOT_ENOUGH_STOCK', line({ stock: 4, reserved: 2, quantity: 3 })],
    ['CANNOT_TRAVEL', line({ packaging: ['VACUUM_SEALED'] })],
  ])('blocks checkout for %s', (problem, item) => {
    const cart = priceCart([item, line()], ready());
    expect(cart.lines.map((l) => l.problem)).toEqual([problem, null]);
    expect(cart.canCheckout).toBe(false);
  });

  it('cannot be checked out while empty or without a known, configured destination', () => {
    expect(priceCart([], ready())).toMatchObject({ canCheckout: false, charge: null });
    for (const destination of [null, { status: 'DISTANCE_UNKNOWN', pincode: '1' } as Destination, { ...ready(), status: 'NOT_CONFIGURED' } as Destination]) {
      expect(priceCart([line()], destination)).toMatchObject({ canCheckout: false, charge: null });
    }
  });
});
