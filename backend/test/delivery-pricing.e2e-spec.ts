import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadDemoData } from '../prisma/demo-data.js';
import type { AdminDeliveryResponse } from '../src/admin/admin-delivery.controller.js';
import type { BookingResponse, QuoteResponse } from '../src/bookings/bookings.dto.js';
import type { CartResponse } from '../src/cart/cart.dto.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import type { OrderResponse } from '../src/orders/orders.dto.js';
import { startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
const PHONE = '+919000000071';
/** Entered distances in kilometres, one PIN code each. */
const ROADS = { near: ['500101', 2], middle: ['500102', 20], edge: ['500103', 30], beyond: ['500104', 90], far: ['500105', 700] } as const;
const UNKNOWN = '110001';
const CATERING = { minCharge: '150', maxCharge: '900', perKmCharge: '12.50' };
const SNACKS = { minCharge: '30', maxCharge: '120', perKmCharge: '4' };

let t: Awaited<ReturnType<typeof startApp>>;
let admin: Agent;
let staff: Agent;
let customer: Agent;
let pack: string;

const code = ({ body }: { body: unknown }) => (body as { error: { code: string } }).error.code;
const settings = async () => (await admin.get(`${V1}/admin/delivery`).expect(200)).body as AdminDeliveryResponse;
const save = (category: 'catering' | 'snacks', body: object) => admin.put(`${V1}/admin/delivery/${category}`).send(body);
const choice = { menuSlug: 'festive-veg-spread', guestCount: 50, swapOptionIds: [], addonIds: [] }; // 50 × ₹240
const quote = async (pincode: string) => (await t.agent().post(`${V1}/bookings/quote`).send({ ...choice, pincode }).expect(200)).body as QuoteResponse;
const catering = async (pincode: string) => (await quote(pincode)).delivery?.charge;
const cartFor = async (agent: Agent, pincode: string) => (await agent.put(`${V1}/cart/pincode`).send({ pincode }).expect(200)).body as CartResponse;
async function snacks(pincode: string, quantity = 3) {
  const guest = t.agent();
  await guest.post(`${V1}/cart/items`).send({ variantId: pack, quantity }).expect(200);
  return (await cartFor(guest, pincode)).delivery;
}
let day = 5;
const book = (pincode: string, expectedTotal: string) =>
  customer.post(`${V1}/bookings`).send({
    ...choice, expectedTotal, idempotencyKey: randomUUID(), eventDate: addDays(businessDay('Asia/Kolkata'), day++), slot: 'LUNCH', deliverySlot: '12:00-12:30',
    contact: { name: 'Test', phone: PHONE }, venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode }, needs: { lessSpice: false, jainFood: false }, acceptedPolicy: true,
  });
const set = (key: string, value: object | number | boolean) => t.prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const unset = (...keys: string[]) => t.prisma.businessSetting.deleteMany({ where: { key: { in: keys } } });

beforeAll(async () => {
  t = await startApp();
  await t.reset();
});
afterAll(async () => {
  await unset('catering.maxDistanceKm', 'payments.reviewBookingsFirst');
  await t.prisma.deliveryZone.updateMany({ where: { minKm: { gte: 0 } }, data: { isActive: true } });
  await t.reset();
  await t.app.close();
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  await unset('catering.maxDistanceKm', 'payments.reviewBookingsFirst');
  for (const [pincode, distanceKm] of Object.values(ROADS)) await t.prisma.deliveryPincode.create({ data: { pincode, distanceKm } });
  admin = await t.signInStaff('ADMIN');
  staff = await t.signInStaff('ADMIN');
  customer = await t.signInCustomer(PHONE);
  pack = (await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-vacuum-snack-400 g' } })).id;
  await save('catering', CATERING).expect(200);
  await save('snacks', SNACKS).expect(200);
});

describe('two tariffs', () => {
  it('charge the minimum, the kilometres or the maximum, each by its own figures', async () => {
    const charges = async (pincode: string) => [await catering(pincode), (await snacks(pincode))?.charge];
    expect(await charges(ROADS.near[0])).toEqual(['150.00', '30.00']);
    expect(await charges(ROADS.middle[0])).toEqual(['250.00', '80.00']);
    expect(await charges(ROADS.edge[0])).toEqual(['375.00', '120.00']);
    expect(await charges(ROADS.far[0])).toEqual(['900.00', '120.00']);
  });

  it('are saved one by one, and neither touches the other', async () => {
    const pincode = ROADS.middle[0];
    const before = await settings();
    const after = (await save('catering', { minCharge: '500', maxCharge: '600', perKmCharge: '1' }).expect(200)).body as AdminDeliveryResponse;
    expect(after).toEqual({ ...before, catering: { ...before.catering, tariff: { minCharge: '500', maxCharge: '600', perKmCharge: '1' } } });
    expect([await catering(pincode), (await snacks(pincode))?.charge]).toEqual(['500.00', '80.00']);
    await save('snacks', { minCharge: '77', maxCharge: '77', perKmCharge: '0' }).expect(200);
    expect([await catering(pincode), (await snacks(pincode))?.charge]).toEqual(['500.00', '77.00']);
    expect(await t.prisma.auditLog.findMany({ where: { action: 'delivery.charges_changed' }, orderBy: { createdAt: 'desc' }, take: 2, select: { entityId: true } })).toEqual([{ entityId: 'snacks' }, { entityId: 'catering' }]);
  });

  it('refuse what makes no sense, and then keep what was there', async () => {
    for (const category of ['catering', 'snacks'] as const) {
      expect(code(await save(category, { minCharge: '100.01', maxCharge: '100', perKmCharge: '5' }).expect(400))).toBe('CHARGE_LIMITS');
      for (const bad of [{ minCharge: '0' }, { maxCharge: '-1' }, { perKmCharge: '' }, { perKmCharge: '1e2' }, { minCharge: null }, { freeAboveAmount: '500' }]) await save(category, { ...CATERING, ...bad }).expect(400);
      await customer.put(`${V1}/admin/delivery/${category}`).send(CATERING).expect(403);
      // The general settings go by the same rule.
      await admin.patch(`${V1}/admin/settings`).send({ values: { [`${category}.delivery`]: { minCharge: '9', maxCharge: '8', perKmCharge: '1' } } }).expect(400);
    }
    expect(await settings()).toMatchObject({ catering: { tariff: CATERING }, snacks: { tariff: SNACKS } });
  });

  it('are never free, however large the order', async () => {
    await t.prisma.deliveryZone.updateMany({ data: { freeAboveAmount: 1 } });
    expect(await catering(ROADS.near[0])).toBe('150.00');
    expect(await snacks(ROADS.near[0], 50)).toMatchObject({ charge: '30.00', freeAbove: null });
  });
});

describe('how far each goes', () => {
  it('is its own: zones are for snacks, the farthest event is for catering', async () => {
    await t.prisma.deliveryZone.updateMany({ where: { minKm: { gte: 30 } }, data: { isActive: false } });
    expect(await snacks(ROADS.beyond[0])).toMatchObject({ status: 'OUT_OF_RANGE', charge: null });
    expect(await catering(ROADS.beyond[0])).toBe('900.00');

    await admin.patch(`${V1}/admin/settings`).send({ values: { 'catering.maxDistanceKm': 10 } }).expect(200);
    expect((await settings()).catering.maxDistanceKm).toBe(10);
    expect(await quote(ROADS.middle[0])).toMatchObject({ totalAmount: '12000.00', delivery: { charge: null, distanceKm: 20 } });
    expect(code(await book(ROADS.middle[0], '12000.00').expect(422))).toBe('OUTSIDE_SERVICE_AREA');
    expect(await snacks(ROADS.middle[0])).toMatchObject({ status: 'READY', charge: '80.00' });
  });
});

describe('a distance nobody knows', () => {
  it('stops an order of snacks', async () => {
    await customer.post(`${V1}/cart/items`).send({ variantId: pack, quantity: 2 }).expect(200);
    expect(await cartFor(customer, UNKNOWN)).toMatchObject({ canCheckout: false, delivery: { status: 'DISTANCE_UNKNOWN', charge: null } });
    const order = { idempotencyKey: randomUUID(), contact: { name: 'Test', phone: PHONE }, address: { addressLine: '1 Test Street', city: 'Delhi', pincode: UNKNOWN }, expectedTotal: '361.00', acceptedPolicy: true };
    expect(code(await customer.post(`${V1}/orders`).send(order).expect(409))).toBe('CANNOT_DELIVER');
  });

  it('holds a booking back from payment until staff have set the charge', async () => {
    await set('payments.reviewBookingsFirst', false);
    expect(await quote(UNKNOWN)).toMatchObject({ totalAmount: '12000.00', delivery: { charge: null, distanceKm: null } });
    // Others pay straight away.
    expect((await book(ROADS.near[0], '12150.00').expect(201)).body).toMatchObject({ status: 'AWAITING_PAYMENT' });
    const { bookingNumber, status } = (await book(UNKNOWN, '12000.00').expect(201)).body as BookingResponse;
    expect(status).toBe('PENDING');

    const charge = (value: unknown, as = staff) => as.post(`${V1}/admin/bookings/${bookingNumber}/delivery-charge`).send({ charge: value });
    for (const bad of ['0', '-5', '', null, '5.555']) await charge(bad).expect(400);
    await charge('700', customer).expect(403);
    const results = await Promise.all([charge('700.50'), charge('700.50')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const agreed = { totalAmount: '12700.50', balanceAmount: '12700.50', advanceAmount: '12700.50', price: { delivery: { charge: '700.50', distanceKm: null }, lines: [], pricePerPerson: '240.00' } };
    expect((await customer.get(`${V1}/bookings/${bookingNumber}`).expect(200)).body).toMatchObject(agreed);
    expect(code(await charge('1').expect(409))).toBe('DELIVERY_AGREED');
    expect((await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'CONFIRMED' }).expect(200)).body).toMatchObject(agreed);
  });

  it('can have its charge set only before payment is asked for', async () => {
    const { bookingNumber } = (await book(UNKNOWN, '12000.00').expect(201)).body as BookingResponse;
    await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);
    const late = await staff.post(`${V1}/admin/bookings/${bookingNumber}/delivery-charge`).send({ charge: '100' }).expect(409);
    expect(code(late)).toBe('DELIVERY_CLOSED');
  });
});

describe('what was agreed before', () => {
  it('stays when the charges change', async () => {
    const pincode = ROADS.middle[0];
    const { bookingNumber } = (await book(pincode, '12250.00').expect(201)).body as BookingResponse;
    await customer.post(`${V1}/cart/items`).send({ variantId: pack, quantity: 2 }).expect(200);
    const { total } = await cartFor(customer, pincode);
    const order = { idempotencyKey: randomUUID(), contact: { name: 'Test', phone: PHONE }, address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode }, expectedTotal: total, acceptedPolicy: true };
    const { orderNumber } = (await customer.post(`${V1}/orders`).send(order).expect(201)).body as OrderResponse;
    // An order from when delivery was free.
    const free = await t.prisma.snackOrder.create({ data: { orderNumber: 'OLD-FREE-1', customerId: (await t.prisma.snackOrder.findUniqueOrThrow({ where: { orderNumber } })).customerId, idempotencyKey: randomUUID(), contactName: 'Test', contactPhone: PHONE, addressLine: '1', city: 'Hyderabad', pincode, subtotal: 600, deliveryCharge: 0, totalAmount: 600, policySnapshot: { cancellationPolicy: 'Then' } } });

    for (const category of ['catering', 'snacks'] as const) await save(category, { minCharge: '5000', maxCharge: '5000', perKmCharge: '0' }).expect(200);
    for (const [agent, path] of [[customer, ''], [staff, '/admin']] as const) {
      expect((await agent.get(`${V1}${path}/bookings/${bookingNumber}`).expect(200)).body).toMatchObject({ totalAmount: '12250.00', price: { delivery: { charge: '250.00', distanceKm: 20 } } });
      expect((await agent.get(`${V1}${path}/orders/${orderNumber}`).expect(200)).body).toMatchObject({ deliveryCharge: '80.00', totalAmount: total });
      expect((await agent.get(`${V1}${path}/orders/${free.orderNumber}`).expect(200)).body).toMatchObject({ deliveryCharge: '0.00', totalAmount: '600.00' });
    }
    // A price seen before the change is not taken.
    expect(code(await book(pincode, '12250.00').expect(409))).toBe('PRICE_CHANGED');
  });
});

describe('a database from before the charges were separate', () => {
  beforeEach(async () => {
    await unset('catering.delivery', 'catering.earlierDelivery', 'snacks.delivery');
    await t.prisma.deliveryZone.updateMany({ where: { minKm: 0 }, data: { baseCharge: 40, perKmCharge: 2, freeAboveAmount: 500 } });
  });

  it('keeps its charges for both until each has its own, without free delivery', async () => {
    const pincode = ROADS.middle[0];
    expect([await catering(pincode), (await snacks(pincode))?.charge]).toEqual(['80.00', '80.00']);
    expect([await catering(ROADS.beyond[0]), await snacks(ROADS.beyond[0])]).toMatchObject([null, { status: 'NOT_CONFIGURED', charge: null }]);
    const earlier = [{ minKm: 0, maxKm: 30, baseCharge: '40.00', perKmCharge: '2.00' }];
    expect(await settings()).toMatchObject({ catering: { tariff: null, earlier }, snacks: { tariff: null, earlier } });

    await save('snacks', SNACKS).expect(200);
    expect(await settings()).toMatchObject({ catering: { tariff: null, earlier }, snacks: { tariff: SNACKS, earlier: [] } });
    expect([await catering(ROADS.near[0]), (await snacks(ROADS.near[0]))?.charge]).toEqual(['44.00', '30.00']);
  });

  it('keeps those of catering when the zones for snacks change', async () => {
    const { zones } = await settings();
    const body = zones.map(({ id, name, maxKm, allowedPackaging, minOrderAmount, isActive }) => ({ id, name, maxKm, allowedPackaging, minOrderAmount, isActive }));
    const saveZones = (list: object[]) => admin.put(`${V1}/admin/delivery/zones`).send({ zones: list }).expect(200);
    try {
      await saveZones([{ ...body[0], maxKm: 10 }, { ...body[1], isActive: false }, body[2]!]);
      await saveZones([{ ...body[0], maxKm: 5 }, { ...body[1], isActive: false }, body[2]!]);
      expect(await snacks(ROADS.middle[0])).toMatchObject({ status: 'OUT_OF_RANGE' });
      expect(await catering(ROADS.middle[0])).toBe('80.00');
      expect((await settings()).catering.earlier).toEqual([{ minKm: 0, maxKm: 30, baseCharge: '40.00', perKmCharge: '2.00' }]);
    } finally {
      await saveZones(body);
    }
  });

  it('counts a charge of 0 as not decided', async () => {
    await t.prisma.deliveryZone.updateMany({ data: { baseCharge: 0, perKmCharge: 0 } });
    expect(await catering(ROADS.near[0])).toBeNull();
    expect((await admin.get(`${V1}/admin/settings`).expect(200)).body).toMatchObject({ isOrderingOpen: false, missingForOrdering: ['deliveryCharges'] });
    await save('snacks', SNACKS).expect(200);
    expect((await admin.get(`${V1}/admin/settings`).expect(200)).body).toMatchObject({ isOrderingOpen: true });
  });
});
