import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';
import type { Destination } from '../delivery/delivery.service.js';
import { addDelivery, quoteBooking, type PricedAddon, type PricedMenu } from './pricing.js';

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
  'catering.minGuests': 10, 'catering.maxGuests': 200, 'catering.customizationMinGuests': 101,
} as AllSettings;
const quote = (swapOptionIds: string[] = [], addonIds: string[] = [], guestCount = 101) => quoteBooking(menu, addons, { guestCount, swapOptionIds, addonIds }, settings);

describe('quoteBooking', () => {
  it('adds per-person and flat charges exactly, and asks for all of it', () => {
    const result = quote(['s1'], ['flat']);
    expect(result.pricePerPerson.toFixed(2)).toBe('159.75');
    expect(result.totalAmount.toFixed(2)).toBe('16634.75');
    expect(result.advanceAmount.toFixed(2)).toBe('16634.75');
    expect(result.dishes.map((d) => d.dishName)).toEqual(['C', 'B', 'Flat']);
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

describe('addDelivery', () => {
  const zone = { baseCharge: D('40'), perKmCharge: D('2'), freeAboveAmount: null, minOrderAmount: D('0') };
  const to = (km: string, overrides: object = {}) => ({ pincode: '500072', status: 'READY', km: D(km), metres: 0, zone: { ...zone, ...overrides } }) as unknown as Destination;
  const total = ({ totalAmount, delivery }: ReturnType<typeof addDelivery>) => [totalAmount.toFixed(2), delivery?.charge?.toFixed(2)];

  it('adds the charge of the zone to the total, and leaves the price of the food alone', () => {
    const food = quote(['s1'], ['flat']);
    const result = addDelivery(food, to('6.84'));
    expect(total(result)).toEqual(['16688.43', '53.68']);
    expect(result.advanceAmount.toFixed(2)).toBe('16688.43');
    expect(result.additionalCharges.toFixed(2)).toBe('553.68');
    expect(result.pricePerPerson).toEqual(food.pricePerPerson);
    expect(result.lines).toEqual(food.lines);
  });

  it('is free from the order value the owner has set, and not below it', () => {
    expect(total(addDelivery(quote(['s1'], ['flat']), to('6.84', { freeAboveAmount: D('16634.75') })))).toEqual(['16634.75', '0.00']);
    expect(total(addDelivery(quote(['s1'], ['flat']), to('6.84', { freeAboveAmount: D('16634.76') })))).toEqual(['16688.43', '53.68']);
  });

  it.each(['DISTANCE_UNKNOWN', 'OUT_OF_RANGE', 'NOT_CONFIGURED'])('invents no charge when it is %s', (status) => {
    const result = addDelivery(quote(), { pincode: '500072', status } as unknown as Destination);
    expect(result.totalAmount).toEqual(quote().totalAmount);
    expect(result.delivery?.charge).toBeNull();
  });
});
