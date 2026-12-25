import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';
import { quoteBooking, type PricedAddon, type PricedMenu } from './pricing.js';

const D = (n: string) => new Prisma.Decimal(n);
const dish = (name: string) => ({ id: name, name, isActive: true, deletedAt: null, category: { name: 'Curries' } });
const swap = (id: string, name: string, extra: string) => ({ id, isActive: true, minGuests: null, extraPerPerson: D(extra), replacementDish: dish(name) });
const menu = {
  id: 'm', name: 'Menu', pricePerPerson: D('149.50'), minGuests: 10, maxGuests: null, isCustomizable: true, customizationMinGuests: null,
  items: [
    { id: 'i1', isSwappable: true, dish: dish('A'), swapOptions: [swap('s1', 'C', '10.25'), swap('s2', 'D', '0'), swap('s3', 'B', '5')] },
    { id: 'i2', isSwappable: false, dish: dish('B'), swapOptions: [swap('s4', 'E', '1')] },
  ],
} as unknown as PricedMenu;
const addons = [
  { id: 'flat', menuId: null, name: 'Flat', isActive: true, minGuests: null, chargeType: 'FLAT', price: D('500'), dish: null, dishId: null },
  { id: 'other', menuId: 'other-menu', name: 'Other', isActive: true, minGuests: null, chargeType: 'FLAT', price: D('1'), dish: null, dishId: null },
] as unknown as PricedAddon[];
const settings = {
  'catering.minGuests': 10, 'catering.maxGuests': 200, 'catering.customizationMinGuests': 101, 'payments.advance': { type: 'PERCENTAGE', value: 33 },
} as AllSettings;
const quote = (swapOptionIds: string[] = [], addonIds: string[] = [], guestCount = 101, s = settings) => quoteBooking(menu, addons, { guestCount, swapOptionIds, addonIds }, s);

describe('quoteBooking', () => {
  it('adds per-person and flat charges exactly, and rounds the advance to paise', () => {
    const result = quote(['s1'], ['flat']);
    expect(result.pricePerPerson.toFixed(2)).toBe('159.75');
    expect(result.totalAmount.toFixed(2)).toBe('16634.75');
    expect(result.advanceAmount.toFixed(2)).toBe('5489.47');
    expect(result.dishes.map((d) => d.dishName)).toEqual(['C', 'B', 'Flat']);
  });

  it('never asks for a fixed advance above the total', () => {
    const result = quote([], [], 10, { ...settings, 'payments.advance': { type: 'FIXED', value: 5000 } });
    expect(result.advanceAmount.toFixed(2)).toBe('1495.00');
  });

  it.each([
    ['two swaps of one dish', ['s1', 's2'], [], 'DISH_SWAPPED_TWICE'],
    ['a dish already on the menu', ['s3'], [], 'DISH_CHOSEN_TWICE'],
    ['a dish that may not be swapped', ['s4'], [], 'CUSTOMIZATION_UNAVAILABLE'],
    ["another menu's extra", [], ['other'], 'CUSTOMIZATION_UNAVAILABLE'],
  ])('refuses %s', (_name, swaps, extras, code) => {
    expect(() => quote(swaps, extras)).toThrow(expect.objectContaining({ response: expect.objectContaining({ code }) as unknown }) as Error);
  });
});
