import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import type { CartResponse } from '../src/cart/cart.dto.js';
import { RoadDistanceService } from '../src/delivery/road-distance.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import type { OrderResponse } from '../src/orders/orders.dto.js';
import { PlacesService } from '../src/places/places.service.js';
import { startApp, type Agent } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
const V1 = '/api/v1';
const PHONE = '+919000000051';
const code = (res: { body: unknown }) => (res.body as { error: { code: string } }).error.code;

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await t.app.close();
  t = await startApp();
  await t.reset();
  await loadDemoData(t.prisma);
  customer = await t.signInCustomer(PHONE);
});
afterAll(async () => {
  await t.reset();
  await t.app.close();
});

describe('without a maps provider', () => {
  it('says so, and only to customers', async () => {
    expect((await customer.get(`${V1}/places/status`).expect(200)).body).toEqual({ isAvailable: false });
    expect(code(await customer.post(`${V1}/places/suggestions`).send({ input: 'chanda', session: randomUUID() }).expect(503))).toBe('PLACES_UNAVAILABLE');
    await customer.post(`${V1}/places/suggestions`).send({ input: 'ch', session: randomUUID() }).expect(400);
    await customer.post(`${V1}/places/choice`).send({ placeId: '../places', session: randomUUID() }).expect(400);
    for (const path of ['suggestions', 'choice']) await t.agent().post(`${V1}/places/${path}`).send({}).expect(401);
  });

  it('drops a place it cannot check and goes by the PIN code', async () => {
    const { delivery } = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local, placeId: 'place-1' }).expect(200)).body as CartResponse;
    expect(delivery).toMatchObject({ placeId: null, distanceKm: 10, charge: null });
  });
});

it('prices delivery to the chosen place, and orders only to that place', async () => {
  vi.spyOn(t.app.get(PlacesService), 'isIn').mockImplementation((placeId, pincode) => Promise.resolve(placeId === 'near' && pincode === demoPincodes.local));
  const find = t.app.get(RoadDistanceService).find.bind(t.app.get(RoadDistanceService));
  vi.spyOn(t.app.get(RoadDistanceService), 'find').mockImplementation((pincode, placeId) => (placeId === 'near' ? Promise.resolve(new Prisma.Decimal('4')) : find(pincode)));

  const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
  const guest = t.agent();
  await guest.post(`${V1}/cart/items`).send({ variantId: id, quantity: 1 }).expect(200);
  const pick = async (agent: Agent, placeId?: string) => (await agent.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local, placeId }).expect(200)).body as CartResponse;
  // ₹40 + ₹2 for each km by road.
  expect((await pick(guest)).delivery).toMatchObject({ distanceKm: 10, charge: '60.00', placeId: null });
  expect((await pick(guest, 'elsewhere')).delivery).toMatchObject({ distanceKm: 10, placeId: null });
  expect((await pick(guest, 'near')).delivery).toMatchObject({ distanceKm: 4, charge: '48.00', placeId: 'near' });

  // Signing in keeps the place along with the cart.
  await guest.post(`${V1}/auth/otp/request`).send({ phone: '9000000052' }).expect(200);
  await guest.post(`${V1}/auth/otp/verify`).send({ phone: '9000000052', code: t.codes.get('+919000000052') }).expect(204);
  const cart = (await guest.get(`${V1}/cart`).expect(200)).body as CartResponse;
  expect(cart.delivery).toMatchObject({ placeId: 'near' });

  const address = { addressLine: 'Flat 2, Test Towers', city: 'Hyderabad', state: 'Telangana', pincode: demoPincodes.local, placeId: 'near', latitude: 17.495123, longitude: 78.325456 };
  const order = (body: object) => guest.post(`${V1}/orders`).send({ idempotencyKey: randomUUID(), contact: { name: 'Test', phone: PHONE, email: 'test@example.com' }, address, expectedTotal: cart.total, acceptedPolicy: true, ...body });
  expect(code(await order({ address: { ...address, placeId: undefined } }).expect(409))).toBe('PINCODE_CHANGED');
  const placed = (await order({}).expect(201)).body as OrderResponse;
  expect(placed).toMatchObject({ distanceKm: 4, deliveryCharge: '48.00', address });
});

it('keeps the place with a saved address', async () => {
  const body = { name: 'Test', phone: PHONE, addressLine: 'Flat 2', city: 'Hyderabad', state: 'Telangana', pincode: '500050', placeId: 'place-1', latitude: 17.495123, longitude: 78.325456 };
  expect((await customer.post(`${V1}/account/addresses`).send(body).expect(201)).body).toMatchObject([body]);
  await customer.post(`${V1}/account/addresses`).send({ ...body, placeId: 'https://evil.example/' }).expect(400);
});
