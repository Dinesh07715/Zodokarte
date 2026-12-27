import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import type { BookingResponse, QuoteResponse } from '../src/bookings/bookings.dto.js';
import type { CartResponse } from '../src/cart/cart.dto.js';
import { RoadDistanceService } from '../src/delivery/road-distance.service.js';
import { addDays, businessDay } from '../src/common/business-time.js';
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
  it('says so, also to visitors', async () => {
    expect((await customer.get(`${V1}/places/status`).expect(200)).body).toEqual({ isAvailable: false });
    expect(code(await customer.post(`${V1}/places/suggestions`).send({ input: 'chanda', session: randomUUID() }).expect(503))).toBe('PLACES_UNAVAILABLE');
    await customer.post(`${V1}/places/suggestions`).send({ input: 'ch', session: randomUUID() }).expect(400);
    await customer.post(`${V1}/places/choice`).send({ placeId: '../places', session: randomUUID() }).expect(400);
    for (const path of ['suggestions', 'choice', 'at']) await t.agent().post(`${V1}/places/${path}`).send({}).expect(400);
    expect(code(await t.agent().post(`${V1}/places/at`).send({ latitude: 17.4, longitude: 78.4 }).expect(503))).toBe('PLACES_UNAVAILABLE');
  });

  it('drops a place it cannot check and goes by the PIN code', async () => {
    const { delivery } = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local, placeId: 'place-1' }).expect(200)).body as CartResponse;
    expect(delivery).toMatchObject({ placeId: null, distanceKm: 10, charge: null });
  });
});

it('prices delivery to the chosen place, and orders only to that place', async () => {
  vi.spyOn(t.app.get(PlacesService), 'isIn').mockImplementation((placeId, pincode) => Promise.resolve(placeId === 'near' && pincode === demoPincodes.local));
  const find = t.app.get(RoadDistanceService).find.bind(t.app.get(RoadDistanceService));
  vi.spyOn(t.app.get(RoadDistanceService), 'find').mockImplementation((pincode, placeId) => (placeId === 'near' ? Promise.resolve({ km: new Prisma.Decimal('4') }) : find(pincode)));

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

  const address = { addressLine: 'Flat 2, Test Towers', city: 'Hyderabad', state: 'Telangana', pincode: demoPincodes.local, placeId: 'near' };
  const order = (body: object) => guest.post(`${V1}/orders`).send({ idempotencyKey: randomUUID(), contact: { name: 'Test', phone: PHONE }, address, expectedTotal: cart.total, acceptedPolicy: true, ...body });
  expect(code(await order({ address: { ...address, placeId: undefined } }).expect(409))).toBe('PINCODE_CHANGED');
  const placed = (await order({}).expect(201)).body as OrderResponse;
  expect(placed).toMatchObject({ distanceKm: 4, deliveryCharge: '48.00', address });
});

it('keeps the place with a saved address', async () => {
  const body = { name: 'Test', phone: PHONE, addressLine: 'Flat 2', city: 'Hyderabad', state: 'Telangana', pincode: '500050', placeId: 'place-1', latitude: 17.495123, longitude: 78.325456 };
  expect((await customer.post(`${V1}/account/addresses`).send(body).expect(201)).body).toMatchObject([body]);
  await customer.post(`${V1}/account/addresses`).send({ ...body, placeId: 'https://evil.example/' }).expect(400);
});

describe('with Google, simulated', () => {
  const kitchen = { latitude: 17.4, longitude: 78.4 };
  /** Made up: a point in each PIN code and its metres by road. */
  const spots = {
    '500072': { latitude: 17.4948, longitude: 78.3996, metres: 6842 },
    '500085': { latitude: 17.4932, longitude: 78.3914, metres: 8000 },
    '500050': { latitude: 17.4949, longitude: 78.3255, metres: 29_999 },
    '500081': { latitude: 17.4483, longitude: 78.3915, metres: 30_010 },
  };
  type Spot = keyof typeof spots;
  const point = (pincode: Spot) => ({ latitude: spots[pincode].latitude, longitude: spots[pincode].longitude });
  const same = (a: { latitude: number }, b: { latitude: number }) => a.latitude === b.latitude;
  let isDown = false;
  let asked: string[] = [];

  const google = (url: string, init?: RequestInit): object => {
    if (url.startsWith('https://routes.googleapis.com/')) {
      const { origin, destination } = JSON.parse(init!.body as string) as { origin: { location: { latLng: object } }; destination: { address?: string; location?: { latLng: { latitude: number } } } };
      expect(origin.location.latLng).toEqual(kitchen);
      const spot = Object.entries(spots).find(([pincode, s]) => (destination.location ? same(s, destination.location.latLng) : destination.address?.startsWith(pincode)));
      return spot ? { routes: [{ distanceMeters: spot[1].metres }], geocodingResults: { destination: { type: ['postal_code'] } } } : {};
    }
    if (url.startsWith('https://maps.googleapis.com/maps/api/geocode/json')) {
      const latitude = Number(new URL(url).searchParams.get('latlng')!.split(',')[0]);
      const [pincode, spot] = Object.entries(spots).find(([, s]) => same(s, { latitude })) ?? [];
      if (!spot) return { status: 'ZERO_RESULTS', results: [] };
      return {
        status: 'OK',
        results: [{ place_id: `at-${pincode}`, formatted_address: `1, Test Road, Hyderabad, Telangana ${pincode}, India`, address_components: [{ long_name: 'Hyderabad', types: ['locality'] }, { long_name: pincode, types: ['postal_code'] }], geometry: { location: { lat: spot.latitude, lng: spot.longitude } }, types: ['street_address'] }],
      };
    }
    if (url.endsWith('/places:autocomplete')) return { suggestions: [{ placePrediction: { placeId: 'towers', types: ['premise'], structuredFormat: { mainText: { text: 'Test Towers' }, secondaryText: { text: 'Hyderabad' } } } }] };
    return { id: 'towers', formattedAddress: 'Test Towers, Hyderabad, Telangana 500072, India', addressComponents: [{ longText: 'Hyderabad', types: ['locality'] }, { longText: '500072', types: ['postal_code'] }], location: point('500072'), types: ['premise'] };
  };

  beforeEach(async () => {
    isDown = false;
    asked = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      asked.push(url);
      return Promise.resolve(isDown ? new Response('{}', { status: 503 }) : Response.json(google(url, init)));
    });
    await t.app.close();
    t = await startApp({ MAPS_PROVIDER: 'google', GOOGLE_MAPS_API_KEY: 'secret-key' });
    await t.prisma.businessSetting.upsert({ where: { key: 'business.kitchenLocation' }, create: { key: 'business.kitchenLocation', value: kitchen }, update: { value: kitchen } });
    await t.prisma.deliveryPincode.deleteMany();
    customer = await t.signInCustomer('+919000000053'); // Another number: a second code so soon is refused.
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await t.prisma.businessSetting.deleteMany({ where: { key: { in: ['business.kitchenLocation', 'catering.maxDistanceKm'] } } });
  });

  const locate = async (agent: Agent, body: object) => ((await agent.put(`${V1}/cart/pincode`).send(body).expect(200)).body as CartResponse).delivery;

  it('takes a visitor from a few letters to the point, and from a moved pin to its address', async () => {
    const guest = t.agent();
    const session = randomUUID();
    expect((await guest.post(`${V1}/places/suggestions`).send({ input: 'test tow', session }).expect(200)).body).toMatchObject([{ placeId: 'towers', title: 'Test Towers' }]);
    expect((await guest.post(`${V1}/places/choice`).send({ placeId: 'towers', session }).expect(200)).body).toMatchObject({ pincode: '500072', ...point('500072') });
    expect((await guest.post(`${V1}/places/at`).send(point('500085')).expect(200)).body).toMatchObject({ nearest: { place: { pincode: '500085', ...point('500085') }, distance: 0 } });
    expect((await guest.post(`${V1}/places/at`).send({ latitude: 1, longitude: 2 }).expect(200)).body).toEqual({ nearest: null });
    await guest.post(`${V1}/places/at`).send({ latitude: 91, longitude: 2 }).expect(400);
    await guest.post(`${V1}/places/at`).send({ latitude: 17 }).expect(400);
  });

  it.each([
    ['500072', 6.84, 6842, '53.68'],
    ['500085', 8, 8000, '56.00'],
    ['500050', 30, 29_999, '100.00'],
  ] as const)('prices the road to a point in %s by the rules of its zone', async (pincode, distanceKm, distanceMeters, charge) => {
    const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
    const guest = t.agent();
    await guest.post(`${V1}/cart/items`).send({ variantId: id, quantity: 1 }).expect(200);
    expect(await locate(guest, { pincode, ...point(pincode) })).toMatchObject({ status: 'READY', distanceKm, distanceMeters, charge, ...point(pincode), placeId: null });
  });

  it('works everything out again for the order, whatever the browser says', async () => {
    const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
    await customer.post(`${V1}/cart/items`).send({ variantId: id, quantity: 1 }).expect(200);
    await customer.put(`${V1}/cart/pincode`).send({ pincode: '500072', ...point('500072') }).expect(200);
    const { total } = (await customer.get(`${V1}/cart`).expect(200)).body as CartResponse;
    const address = { addressLine: 'Flat 2, Test Towers', city: 'Hyderabad', pincode: '500072', ...point('500072') };
    const order = (body: object) => customer.post(`${V1}/orders`).send({ idempotencyKey: randomUUID(), contact: { name: 'Test', phone: PHONE }, address, expectedTotal: total, acceptedPolicy: true, ...body });
    await order({ distanceKm: 1 }).expect(400);
    await order({ deliveryCharge: '0.00' }).expect(400);
    // The pin moved after the total was shown.
    expect(code(await order({ address: { ...address, ...point('500050') } }).expect(409))).toBe('PRICE_CHANGED');
    expect(code(await order({ address: { ...address, latitude: 1, longitude: 2 } }).expect(409))).toBe('CANNOT_DELIVER');
    expect((await order({}).expect(201)).body).toMatchObject({ distanceKm: 6.84, deliveryCharge: '53.68', address });
  });

  it('gains nobody anything to name a nearer PIN code, or a nearer point', async () => {
    expect(await locate(customer, { pincode: '500072', ...point('500050') })).toMatchObject({ distanceMeters: 29_999 });
    expect(await locate(customer, { pincode: '500050', ...point('500072') })).toMatchObject({ distanceMeters: 29_999 });
  });

  it('refuses what is beyond the zones the owner delivers to', async () => {
    await t.prisma.deliveryZone.updateMany({ where: { minKm: { gte: 30 } }, data: { isActive: false } });
    expect(await locate(customer, { pincode: '500050', ...point('500050') })).toMatchObject({ status: 'READY' });
    expect(await locate(customer, { pincode: '500081', ...point('500081') })).toMatchObject({ status: 'OUT_OF_RANGE', distanceKm: 30.01, charge: null });
  });

  it('while Google fails, goes by the distance the owner entered and otherwise says it is temporary', async () => {
    isDown = true;
    expect(await locate(customer, { pincode: '500072', ...point('500072') })).toMatchObject({ status: 'DISTANCE_UNKNOWN', isTemporary: true, charge: null });
    await t.prisma.deliveryPincode.create({ data: { pincode: '500072', distanceKm: 9 } });
    expect(await locate(customer, { pincode: '500072', ...point('500072') })).toMatchObject({ status: 'READY', distanceKm: 9 });
    isDown = false;
    expect(await locate(customer, { pincode: '500072', ...point('500072') })).toMatchObject({ distanceKm: 6.84 });
  });

  it('caters as far as the owner travels, to the very point', async () => {
    await t.prisma.businessSetting.upsert({ where: { key: 'catering.maxDistanceKm' }, create: { key: 'catering.maxDistanceKm', value: 30 }, update: { value: 30 } });
    const reach = async (pincode: Spot) => (await t.agent().post(`${V1}/bookings/reach`).send({ pincode, ...point(pincode) }).expect(200)).body as object;
    expect(await reach('500072')).toMatchObject({ status: 'REACHABLE', distanceKm: 6.84, distanceMeters: 6842 });
    expect(await reach('500050')).toMatchObject({ status: 'REACHABLE', distanceMeters: 29_999 });
    expect(await reach('500081')).toMatchObject({ status: 'OUTSIDE', distanceMeters: 30_010 });
  });

  describe('catering', () => {
    const choice = { menuSlug: 'festive-veg-spread', guestCount: 50, swapOptionIds: [], addonIds: [] };
    const quote = async (body: object = {}) => (await t.agent().post(`${V1}/bookings/quote`).send({ ...choice, ...body }).expect(200)).body as QuoteResponse;
    const book = (body: object) =>
      customer.post(`${V1}/bookings`).send({
        ...choice, idempotencyKey: randomUUID(), eventDate: addDays(businessDay('Asia/Kolkata'), 10), slot: 'LUNCH', deliverySlot: '12:00-12:30', contact: { name: 'Test', phone: PHONE },
        venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500072', ...point('500072') }, needs: { lessSpice: false, jainFood: false }, acceptedPolicy: true, ...body,
      });
    beforeEach(() => t.prisma.deliveryZone.updateMany({ data: { freeAboveAmount: null } }));

    it('charges delivery by itself, by the zones for snacks, and keeps it with the booking', async () => {
      // 50 guests × ₹240, and ₹40 + ₹2 × 6.84 km.
      expect(await quote()).toMatchObject({ totalAmount: '12000.00', delivery: null });
      const price = await quote({ pincode: '500072', ...point('500072') });
      expect(price).toMatchObject({ pricePerPerson: '240.00', totalAmount: '12053.68', advanceAmount: '12053.68', delivery: { charge: '53.68', distanceKm: 6.84 }, lines: [] });

      expect(code(await book({ expectedTotal: '12000.00' }).expect(409))).toBe('PRICE_CHANGED');
      await book({ expectedTotal: price.totalAmount, deliveryCharge: '0.00' }).expect(400);
      expect(code(await book({ expectedTotal: price.totalAmount, venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050', ...point('500050') } }).expect(409))).toBe('PRICE_CHANGED');
      const booking = (await book({ expectedTotal: price.totalAmount }).expect(201)).body as BookingResponse;
      expect(booking).toMatchObject({ totalAmount: '12053.68', balanceAmount: '12053.68', price: { delivery: price.delivery, lines: [] } });

      // Another charge from now on does not touch it, and staff can confirm it.
      await t.prisma.deliveryZone.updateMany({ data: { baseCharge: 90 } });
      const staff = await t.signInStaff('STAFF');
      const confirmed = await staff.patch(`${V1}/admin/bookings/${booking.bookingNumber}/status`).send({ status: 'CONFIRMED' }).expect(200);
      expect(confirmed.body).toMatchObject({ totalAmount: '12053.68', price: { delivery: { charge: '53.68' } } });
    });

    it('is free from the order value the owner has set', async () => {
      await t.prisma.deliveryZone.updateMany({ data: { freeAboveAmount: 12000 } });
      expect(await quote({ pincode: '500072', ...point('500072') })).toMatchObject({ totalAmount: '12000.00', delivery: { charge: '0.00' } });
      expect((await book({ expectedTotal: '12000.00' }).expect(201)).body).toMatchObject({ price: { delivery: { charge: '0.00' }, lines: [] } });
    });

    it('says when it does not know the charge, and takes the booking without one', async () => {
      isDown = true;
      expect(await quote({ pincode: '500072', ...point('500072') })).toMatchObject({ totalAmount: '12000.00', delivery: { charge: null, distanceKm: null } });
      expect((await book({ expectedTotal: '12000.00' }).expect(201)).body).toMatchObject({ totalAmount: '12000.00', price: { delivery: { charge: null } } });
    });

    it('leaves bookings made before as they were', async () => {
      const { bookingNumber } = (await book({ expectedTotal: '12053.68' }).expect(201)).body as BookingResponse;
      await t.prisma.booking.update({ where: { bookingNumber }, data: { policySnapshot: { cancellationPolicy: 'Then' } } });
      expect((await customer.get(`${V1}/bookings/${bookingNumber}`).expect(200)).body).toMatchObject({ cancellationPolicy: 'Then', price: { delivery: null } });
    });
  });

  it('counts the requests for the owner and stops at the day\'s limit', async () => {
    await t.app.close();
    t = await startApp({ MAPS_PROVIDER: 'google', GOOGLE_MAPS_API_KEY: 'secret-key', GOOGLE_MAPS_DAILY_LIMIT: '2' });
    const guest = t.agent();
    const at = (latitude: number) => guest.post(`${V1}/places/at`).send({ latitude, longitude: 78 });
    await at(17.1).expect(200);
    await at(17.2).expect(200);
    await at(17.3).expect(503);
    expect(asked).toHaveLength(2);
    const admin = await t.signInStaff('ADMIN');
    expect((await admin.get(`${V1}/admin/delivery`).expect(200)).body).toMatchObject({ maps: { isConnected: true, hasKitchen: true, dailyLimit: 2, usage: { geocoding: 2, routes: 0 } } });
  });
});
