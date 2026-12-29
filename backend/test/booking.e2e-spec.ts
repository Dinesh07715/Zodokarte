import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_MENU, demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import type { BookingResponse, DayResponse, QuoteResponse } from '../src/bookings/bookings.dto.js';
import type { CustomizationResponse } from '../src/catering/catering.responses.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import { OtpSender } from '../src/auth/otp-sender.js';
import { startApp, type Agent } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let options: { swap: string; addon: string };

const DATE = addDays(businessDay('Asia/Kolkata'), 10);
const PHONE = '+919000000001';

beforeAll(async () => {
  t = await startApp();
  await loadDemoData(t.prisma);
  const { body } = (await t.agent().get(`/api/v1/catering/menus/${DEMO_MENU}/customization`)) as { body: CustomizationResponse };
  options = { swap: body.swaps[0]!.options[0]!.id, addon: body.addons[0]!.id };
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  customer = await t.signInCustomer(PHONE);
});
afterAll(async () => {
  await t.reset();
  await t.app.close();
});

const OLD_TIMES = { eventStart: '11:00', delivery: '12:00', serving: '13:00' };
const request = (overrides: object = {}) => ({
  idempotencyKey: randomUUID(),
  menuSlug: 'festive-veg-spread',
  guestCount: 50,
  swapOptionIds: [] as string[],
  addonIds: [] as string[],
  eventDate: DATE,
  slot: 'LUNCH',
  deliverySlot: '12:00-12:30',
  contact: { name: 'Test Customer', phone: '9000000001', email: '' },
  venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
  needs: { lessSpice: true, jainFood: false },
  expectedTotal: '12000.00',
  acceptedPolicy: true,
  ...overrides,
});
const book = async (overrides: object = {}, status = 201, as = customer) => (await as.post('/api/v1/bookings').send(request(overrides)).expect(status)).body as BookingResponse;
const refused = (body: unknown) => (body as { error: { code: string } }).error.code;
const ledger = () => t.prisma.bookingAvailability.findFirst({ where: { date: new Date(DATE), slot: 'LUNCH' } });
const setting = (key: string, value: number | boolean) => t.prisma.businessSetting.update({ where: { key }, data: { value } });

describe('the complete journey', () => {
  it('goes from an open date to a delivered event', async () => {
    const days = (await t.agent().get(`/api/v1/bookings/availability?from=${DATE}&days=1&guests=120`).expect(200)).body as DayResponse[];
    expect(days).toEqual([{ date: DATE, slots: ['BREAKFAST', 'LUNCH', 'EVENING', 'DINNER'].map((slot) => ({ slot, status: 'AVAILABLE' })) }]);

    // 120 guests × (₹290 + ₹15 swap) + ₹1,500 flat extra = ₹38,100, all of it to be paid.
    const choice = { menuSlug: DEMO_MENU, guestCount: 120, swapOptionIds: [options.swap], addonIds: [options.addon] };
    const quote = (await t.agent().post('/api/v1/bookings/quote').send(choice).expect(200)).body as QuoteResponse;
    expect(quote).toMatchObject({ pricePerPerson: '305.00', additionalCharges: '1500.00', totalAmount: '38100.00', advanceAmount: '38100.00', balanceAmount: '0.00' });
    expect(quote.dishes).toContain('Guthuvankaya Curry');
    expect(quote.dishes).not.toContain('Veg Curry');

    const booking = await book({ ...choice, expectedTotal: quote.totalAmount });
    expect(booking).toMatchObject({ status: 'PENDING', canCancel: true, amountPaid: '0.00', needs: { lessSpice: true }, schedule: null });
    // 12:00 to 12:30 in Hyderabad.
    const delivery = { start: `${DATE}T06:30:00.000Z`, end: `${DATE}T07:00:00.000Z` };
    expect(booking.deliverySlot).toEqual(delivery);
    expect(booking).not.toHaveProperty('eventType');
    expect(booking.bookingNumber).toMatch(/^1\d{8}$/);
    const dishes = booking.courses.flatMap((c) => c.dishes);
    expect(dishes).toContain('Guthuvankaya Curry');
    expect(dishes).toContain('Sample live counter');
    expect(dishes).not.toContain('Veg Curry');
    expect(await ledger()).toMatchObject({ bookedCount: 1, bookedGuests: 120 });

    const staff = await t.signInStaff('ADMIN');
    const path = `/api/v1/admin/bookings/${booking.bookingNumber}`;
    expect((await staff.get(path).expect(200)).body).toMatchObject({ deliverySlot: delivery, totalAmount: '38100.00', balanceAmount: '38100.00' });
    await staff.post(`${path}/notes`).send({ body: 'Internal remark' }).expect(200);
    for (const status of ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) await staff.patch(`${path}/status`).send({ status }).expect(200);

    const res = await customer.get(`/api/v1/bookings/${booking.bookingNumber}`).expect(200);
    const seen = res.body as BookingResponse;
    expect(seen.timeline.map((e) => e.status)).toEqual(['PENDING', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(res.text).not.toContain('Internal remark');
    expect((await customer.get('/api/v1/bookings')).body).toHaveLength(1);
  });
});

describe('a customer without a mobile number', () => {
  it('proves one before the booking', async () => {
    const phone = '+919000000091';
    const google = await t.signInCustomer(phone);
    await t.prisma.user.update({ where: { phone }, data: { phone: null, phoneVerifiedAt: null, googleSubject: 'google-1', googleEmail: 'test@example.com' } });
    expect(refused(await book({}, 409, google))).toBe('PHONE_NEEDED');
    await t.prisma.user.update({ where: { googleSubject: 'google-1' }, data: { phone, phoneVerifiedAt: new Date() } });
    await book({}, 201, google);
  });
});

describe('capacity', () => {
  it('gives the last place to exactly one of many simultaneous customers', async () => {
    await setting('catering.maxBookingsPerSlot', 1);
    const customers = await Promise.all(Array.from({ length: 6 }, (_, i) => t.signInCustomer(`+91900000010${i}`)));
    const results = await Promise.all(customers.map((c) => c.post('/api/v1/bookings').send(request())));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(refused(results.find((r) => r.status === 409)!.body)).toBe('SLOT_FULL');
    expect(await t.prisma.booking.count()).toBe(1);
    expect(await ledger()).toMatchObject({ bookedCount: 1, bookedGuests: 50 });
  });

  it('counts guests as well as bookings', async () => {
    await setting('catering.maxGuestsPerSlot', 80);
    await book();
    expect(refused(await book({}, 409))).toBe('SLOT_FULL');
    await book({ guestCount: 30, expectedTotal: '7200.00' });
  });

  it('creates one booking when a submission is repeated, even at the same moment', async () => {
    const body = request();
    const results = await Promise.all([1, 2, 3].map(() => customer.post('/api/v1/bookings').send(body).expect(201)));
    expect(new Set(results.map((r) => (r.body as BookingResponse).bookingNumber)).size).toBe(1);
    expect(await ledger()).toMatchObject({ bookedCount: 1 });
  });

  it('gives the place back once when a request is cancelled', async () => {
    const { bookingNumber } = await book();
    const cancel = () => customer.post(`/api/v1/bookings/${bookingNumber}/cancel`);
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await ledger()).toMatchObject({ bookedCount: 0, bookedGuests: 0 });
  });

  it('refuses blocked dates and respects limits set for one date', async () => {
    const admin = await t.signInStaff('ADMIN');
    const limits = { isBlocked: true, isHoliday: false, maxBookings: null, maxGuests: null };
    await admin.put(`/api/v1/admin/availability/${DATE}/LUNCH`).send(limits).expect(200);
    expect(refused(await book({}, 409))).toBe('SLOT_CLOSED');
    await book({ slot: 'DINNER', deliverySlot: '18:00-19:00' });
    await admin.put(`/api/v1/admin/availability/${DATE}/LUNCH`).send({ ...limits, isBlocked: false, maxGuests: 40 }).expect(200);
    expect(refused(await book({}, 409))).toBe('SLOT_FULL');
  });

  it('takes tiffin, which shares its half of the day with the meal beside it', async () => {
    const tiffin = await book({ slot: 'BREAKFAST', deliverySlot: '08:00-09:00' });
    expect(tiffin).toMatchObject({ slot: 'BREAKFAST', deliverySlot: { start: expect.stringMatching(/T02:30/) as string } });
    expect(await ledger()).toMatchObject({ bookedCount: 1, bookedGuests: 50 });
    const admin = await t.signInStaff('ADMIN');
    await admin.put(`/api/v1/admin/availability/${DATE}/LUNCH`).send({ isBlocked: true, isHoliday: false, maxBookings: null, maxGuests: null }).expect(200);
    expect(refused(await book({ slot: 'BREAKFAST', deliverySlot: '08:00-09:00' }, 409))).toBe('SLOT_CLOSED');
    expect(await book({ slot: 'EVENING', deliverySlot: '17:00-18:00' })).toMatchObject({ slot: 'EVENING' });
    expect(refused(await book({ slot: 'EVENING', deliverySlot: '18:00-19:00' }, 422))).toBe('DELIVERY_SLOT_INVALID');
    expect((await customer.get('/api/v1/bookings').expect(200)).body).toHaveLength(2);
  });

  it('offers a menu only for the meals the owner has chosen', async () => {
    const admin = await t.signInStaff('ADMIN');
    const path = '/api/v1/admin/menus/festive-veg-spread';
    const { name, categoryId, pricePerPerson, minGuests, maxGuests, isFeatured, sortOrder, meals } = (await admin.get(path).expect(200)).body as Record<string, unknown>;
    expect(meals).toEqual(['BREAKFAST', 'LUNCH', 'EVENING', 'DINNER']);
    const save = (chosen?: string[]) => admin.put(path).send({ name, categoryId, pricePerPerson, minGuests, maxGuests, isFeatured, sortOrder, imageUrl: null, meals: chosen });
    await save([]).expect(400);
    await save(['DINNER']).expect(200);
    // Saved without them, the meals stay.
    expect((await save().expect(200)).body).toMatchObject({ meals: ['DINNER'] });
    expect((await t.agent().get('/api/v1/catering/menus/festive-veg-spread').expect(200)).body).toMatchObject({ meals: ['DINNER'] });
    expect(refused(await book({}, 422))).toBe('MENU_NOT_FOR_MEAL');
    await book({ slot: 'DINNER', deliverySlot: '18:00-19:00' });
    // Settings outlive a test.
    await save(['BREAKFAST', 'LUNCH', 'EVENING', 'DINNER']).expect(200);
  });

  it('limits how many unconfirmed requests one customer can hold', async () => {
    for (let i = 0; i < 3; i++) await book({ eventDate: addDays(DATE, i) });
    expect(refused(await book({ eventDate: addDays(DATE, 4) }, 409))).toBe('TOO_MANY_PENDING');
  });
});

describe('checking an event before choosing a menu', () => {
  const event = (overrides: object = {}) => ({ eventDate: DATE, slot: 'LUNCH', deliverySlot: '12:00-12:30', guestCount: 50, pincode: demoPincodes.local, ...overrides });
  const check = (overrides: object = {}) => t.agent().post('/api/v1/bookings/check').send(event(overrides));

  it('says yes to an event that can be booked, without reserving anything', async () => {
    expect((await check().expect(200)).body).toEqual({ isDeliveryChecked: false });
    expect(await ledger()).toBeNull();
  });

  it.each([
    ['too few guests', { guestCount: 9 }, 422, 'TOO_FEW_GUESTS'],
    ['too many guests', { guestCount: 2001 }, 422, 'TOO_MANY_GUESTS'],
    ['too little notice', { eventDate: addDays(businessDay('Asia/Kolkata'), 1) }, 409, 'SLOT_TOO_SOON'],
    ['a date beyond the calendar', { eventDate: addDays(DATE, 400) }, 409, 'SLOT_TOO_FAR'],
    ['an invalid PIN code', { pincode: '012345' }, 400, 'VALIDATION_FAILED'],
    ['no delivery slot', { deliverySlot: undefined }, 400, 'VALIDATION_FAILED'],
    ['the delivery slot of another meal', { deliverySlot: '19:00-20:00' }, 422, 'DELIVERY_SLOT_INVALID'],
  ])('explains %s', async (_name, overrides, status, code) => {
    expect(refused((await check(overrides).expect(status)).body)).toBe(code);
  });

  it('sees dates that are full or closed', async () => {
    await setting('catering.maxGuestsPerSlot', 80);
    await book();
    expect(refused((await check().expect(409)).body)).toBe('SLOT_FULL');
    await check({ guestCount: 30 }).expect(200);
    const admin = await t.signInStaff('ADMIN');
    await admin.put(`/api/v1/admin/availability/${DATE}/LUNCH`).send({ isBlocked: true, isHoliday: false, maxBookings: null, maxGuests: null }).expect(200);
    expect(refused((await check({ guestCount: 30 }).expect(409)).body)).toBe('SLOT_CLOSED');
  });

  it('keeps to the distance the owner has set, also when booking', async () => {
    const admin = await t.signInStaff('ADMIN');
    const reach = async (pincode: string) => ((await t.agent().post('/api/v1/bookings/reach').send({ pincode }).expect(200)).body as { status: string; message: string });
    // Without a limit there is nothing to promise.
    expect(await reach(demoPincodes.local)).toMatchObject({ status: 'CHECKED_BY_HAND' });
    const limit = (km: number | null) => admin.patch('/api/v1/admin/settings').send({ values: { 'catering.maxDistanceKm': km } });
    await limit(-1).expect(400);
    await limit(30).expect(200);
    expect(await reach(demoPincodes.local)).toMatchObject({ status: 'REACHABLE' });
    expect(await reach(demoPincodes.regional)).toMatchObject({ status: 'OUTSIDE', message: expect.stringContaining('150 km by road') as string });
    expect(await reach('110001')).toMatchObject({ status: 'UNKNOWN' });
    await t.agent().post('/api/v1/bookings/reach').send({ pincode: '0' }).expect(400);
    const at = (pincode: string) => ({ venue: { addressLine: '1 Test Street', city: 'Test', pincode } });
    expect((await check().expect(200)).body).toEqual({ isDeliveryChecked: true });
    const far = await check({ pincode: demoPincodes.regional }).expect(422);
    expect(refused(far.body)).toBe('OUTSIDE_SERVICE_AREA');
    expect(far.text).toContain('150 km by road, and we travel up to 30 km');
    expect(refused((await check({ pincode: '110001' }).expect(422)).body)).toBe('DISTANCE_UNKNOWN');
    expect(refused(await book(at(demoPincodes.regional), 422))).toBe('OUTSIDE_SERVICE_AREA');
    expect(await t.prisma.booking.count()).toBe(0);

    // A repeated submission still finds its booking after the limit has shrunk.
    const body = request({ ...at(demoPincodes.local), expectedTotal: '12100.00' }); // With ₹100 for delivery.
    const first = (await customer.post('/api/v1/bookings').send(body).expect(201)).body as BookingResponse;
    await limit(5).expect(200);
    expect((await customer.post('/api/v1/bookings').send(body).expect(201)).body).toMatchObject({ bookingNumber: first.bookingNumber });
    await limit(null).expect(200);
  });

  it('is closed together with booking', async () => {
    await setting('catering.onlineBookingEnabled', false);
    expect(refused((await check().expect(409)).body)).toBe('BOOKING_CLOSED');
  });
});

describe('rules checked on the server', () => {
  it.each([
    ['too few guests', { guestCount: 9, expectedTotal: '2160.00' }, 422, 'TOO_FEW_GUESTS'],
    ['too many guests', { guestCount: 2001, expectedTotal: '48240.00' }, 422, 'TOO_MANY_GUESTS'],
    ['a total that is not ours', { expectedTotal: '1.00' }, 409, 'PRICE_CHANGED'],
    ['less than 48 hours', { eventDate: addDays(businessDay('Asia/Kolkata'), 1) }, 409, 'SLOT_TOO_SOON'],
    ['a past date', { eventDate: '2020-01-01' }, 409, 'SLOT_TOO_SOON'],
    ['a date beyond the calendar', { eventDate: addDays(DATE, 400) }, 409, 'SLOT_TOO_FAR'],
    ['a date that does not exist', { eventDate: '2027-02-30' }, 400, 'VALIDATION_FAILED'],
    ['an unknown menu', { menuSlug: 'nope' }, 422, 'MENU_UNAVAILABLE'],
    ['no delivery slot', { deliverySlot: undefined }, 400, 'VALIDATION_FAILED'],
    ['a slot that does not exist', { deliverySlot: '13:00-13:30' }, 400, 'VALIDATION_FAILED'],
    ['a lunch slot for dinner', { slot: 'DINNER' }, 422, 'DELIVERY_SLOT_INVALID'],
    ['a dinner slot for lunch', { deliverySlot: '18:00-19:00' }, 422, 'DELIVERY_SLOT_INVALID'],
    ['the times asked before', { schedule: OLD_TIMES }, 400, 'VALIDATION_FAILED'],
    ['only the times asked before', { schedule: OLD_TIMES, deliverySlot: undefined }, 400, 'VALIDATION_FAILED'],
    ['no guests', { guestCount: 0 }, 400, 'VALIDATION_FAILED'],
    ['part of a guest', { guestCount: 10.5 }, 400, 'VALIDATION_FAILED'],
    ['half a point on the map', { venue: { addressLine: 'x', city: 'y', pincode: '500050', latitude: 17 } }, 400, 'VALIDATION_FAILED'],
    ['the policy not accepted', { acceptedPolicy: false }, 400, 'VALIDATION_FAILED'],
    ['a price sent by the browser', { totalAmount: '1.00' }, 400, 'VALIDATION_FAILED'],
    ['a missing address', { venue: undefined }, 400, 'VALIDATION_FAILED'],
    ['an invalid PIN code', { venue: { addressLine: 'x', city: 'y', pincode: '012345' } }, 400, 'VALIDATION_FAILED'],
  ])('refuses %s', async (_name, overrides, status, code) => {
    expect(refused(await book(overrides, status))).toBe(code);
    expect(await t.prisma.booking.count()).toBe(0);
    expect((await ledger())?.bookedCount ?? 0).toBe(0);
  });

  it('keeps whether the food is cooked with onions, for the customer and for staff', async () => {
    const needs = { lessSpice: false, jainFood: true };
    const staff = await t.signInStaff('ADMIN');
    for (const onionPreference of ['WITH_ONIONS', 'WITHOUT_ONIONS', undefined] as const) {
      const { bookingNumber, needs: answered } = await book({ needs: { ...needs, onionPreference } });
      expect(answered).toEqual({ ...needs, ...(onionPreference && { onionPreference }) });
      for (const seen of [customer.get(`/api/v1/bookings/${bookingNumber}`), staff.get(`/api/v1/admin/bookings/${bookingNumber}`)]) expect(((await seen.expect(200)).body as BookingResponse).needs).toEqual(answered);
      await customer.post(`/api/v1/bookings/${bookingNumber}/cancel`).expect(200);
    }
    for (const onionPreference of ['BOTH', ['WITH_ONIONS', 'WITHOUT_ONIONS'], true]) await book({ needs: { ...needs, onionPreference } }, 400);
  });

  it('still finds, pays and shows bookings with an older number', async () => {
    const { bookingNumber } = await book();
    const older = 'ZB-7KQ2M9XA';
    await t.prisma.booking.update({ where: { bookingNumber }, data: { bookingNumber: older } });
    expect((await customer.get(`/api/v1/bookings/${older}`).expect(200)).body).toMatchObject({ bookingNumber: older });
    await customer.get(`/api/v1/payments/due?reference=${older}`).expect(200);
    await customer.get(`/api/v1/payments/due?reference=${(await book()).bookingNumber}`).expect(200);
    await customer.get('/api/v1/payments/due?reference=312345678').expect(400);
  });

  it('no longer needs an event type, and ignores one from an older page', async () => {
    const { bookingNumber } = await book({ eventType: 'WEDDING' });
    expect(await t.prisma.booking.findUnique({ where: { bookingNumber } })).toMatchObject({ eventType: null });
  });

  it.each([
    ['before any times were asked', { functionStartsAt: null, deliveryAt: null, servingAt: null }, null],
    ['with the times asked before', { functionStartsAt: `${DATE}T05:30:00Z`, deliveryAt: `${DATE}T06:30:00Z`, servingAt: `${DATE}T07:30:00Z` },
      { eventStart: `${DATE}T05:30:00.000Z`, delivery: `${DATE}T06:30:00.000Z`, serving: `${DATE}T07:30:00.000Z`, setup: null }],
  ])('still shows and confirms bookings made %s, as they were agreed', async (_name, times, schedule) => {
    const { bookingNumber } = await book();
    await t.prisma.booking.update({ where: { bookingNumber }, data: { ...times, eventType: 'WEDDING', advanceAmount: '3000', hasLiftAccess: true, floorNumber: '3', parkingInfo: 'Gate 2' } });
    const old = { bookingNumber, schedule, deliverySlot: null, advanceAmount: '3000.00', needs: { hasLiftAccess: true, floorNumber: '3', parkingInfo: 'Gate 2' } };
    expect((await customer.get(`/api/v1/bookings/${bookingNumber}`).expect(200)).body).toMatchObject(old);
    const staff = await t.signInStaff('ADMIN');
    expect((await staff.get(`/api/v1/admin/bookings/${bookingNumber}`).expect(200)).body).toMatchObject(old);
    await staff.patch(`/api/v1/admin/bookings/${bookingNumber}/status`).send({ status: 'CONFIRMED' }).expect(200);
    expect(await t.prisma.booking.findUnique({ where: { bookingNumber } })).toMatchObject({ eventType: 'WEDDING' });
  });

  it('keeps the point on the map with the address', async () => {
    const venue = { addressLine: '1 Test Street', city: 'Hyderabad', state: 'Telangana', pincode: '500050', latitude: 17.495123, longitude: 78.325456 };
    expect((await book({ venue })).venue).toEqual(venue);
  });

  it('refuses changes below the guest threshold, and options from another menu', async () => {
    const quote = (body: object) => t.agent().post('/api/v1/bookings/quote').send({ swapOptionIds: [], addonIds: [], ...body }).expect(422);
    expect(refused((await quote({ menuSlug: DEMO_MENU, guestCount: 100, swapOptionIds: [options.swap] })).body)).toBe('CUSTOMIZATION_NEEDS_MORE_GUESTS');
    await t.prisma.cateringMenu.update({ where: { slug: 'festive-veg-spread' }, data: { isCustomizable: true } });
    const foreign = await quote({ menuSlug: 'festive-veg-spread', guestCount: 120, swapOptionIds: [options.swap], addonIds: [] });
    expect(refused(foreign.body)).toBe('CUSTOMIZATION_UNAVAILABLE');
    await t.prisma.cateringMenu.update({ where: { slug: 'festive-veg-spread' }, data: { isCustomizable: false } });
  });

  it('keeps the agreed price when the menu price changes later', async () => {
    const { bookingNumber } = await book();
    const where = { slug: 'festive-veg-spread' };
    await t.prisma.cateringMenu.update({ where, data: { pricePerPerson: 999 } });
    expect((await customer.get(`/api/v1/bookings/${bookingNumber}`)).body).toMatchObject({ totalAmount: '12000.00' });
    expect(refused(await book({}, 409))).toBe('PRICE_CHANGED');
    await t.prisma.cateringMenu.update({ where, data: { pricePerPerson: 240 } });
  });

  it("hides one customer's bookings from another", async () => {
    const { bookingNumber } = await book();
    const other = await t.signInCustomer('+919000000002');
    await other.get(`/api/v1/bookings/${bookingNumber}`).expect(404);
    await other.post(`/api/v1/bookings/${bookingNumber}/cancel`).expect(404);
    expect((await other.get('/api/v1/bookings')).body).toEqual([]);
    await t.agent().post('/api/v1/bookings').send(request()).expect(401);
  });
});

describe('staff decisions', () => {
  it('checks the date again before confirming', async () => {
    const { bookingNumber } = await book();
    const admin = await t.signInStaff('ADMIN');
    const slot = `/api/v1/admin/availability/${DATE}/LUNCH`;
    const confirm = () => admin.patch(`/api/v1/admin/bookings/${bookingNumber}/status`).send({ status: 'CONFIRMED' });
    const limits = { isBlocked: false, isHoliday: true, maxBookings: null, maxGuests: null };
    await admin.put(slot).send(limits).expect(200);
    expect(refused((await confirm().expect(409)).body)).toBe('SLOT_CLOSED');
    await admin.put(slot).send({ ...limits, isHoliday: false }).expect(200);
    await confirm().expect(200);
    await customer.post(`/api/v1/bookings/${bookingNumber}/cancel`).expect(409);
  });

  it('does not skip steps, and needs a reason to cancel', async () => {
    const { bookingNumber } = await book();
    const staff = await t.signInStaff('ADMIN');
    const move = (body: object) => staff.patch(`/api/v1/admin/bookings/${bookingNumber}/status`).send(body);
    expect(refused((await move({ status: 'DELIVERED' }).expect(409)).body)).toBe('STATUS_NOT_ALLOWED');
    expect(refused((await move({ status: 'CANCELLED' }).expect(400)).body)).toBe('REASON_REQUIRED');
    await move({ status: 'CANCELLED', note: 'Kitchen closed' }).expect(200);
    expect((await customer.get(`/api/v1/bookings/${bookingNumber}`)).body).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Kitchen closed' });
    expect(await ledger()).toMatchObject({ bookedCount: 0 });
  });
});

describe('pending configuration', () => {
  it('stays closed until the owner has supplied every required value', async () => {
    const admin = await t.signInStaff('ADMIN');
    const patch = (values: object) => admin.patch('/api/v1/admin/settings').send({ values });
    await patch({ 'catering.onlineBookingEnabled': false, 'catering.maxGuestsPerSlot': null, 'payments.cancellationPolicy': null }).expect(200);

    const window = await t.agent().get('/api/v1/bookings/window').expect(200);
    expect(window.body).toMatchObject({ isOpen: false });
    expect(refused(await book({}, 409))).toBe('BOOKING_CLOSED');

    const early = await patch({ 'catering.onlineBookingEnabled': true }).expect(400);
    expect(early.text).toContain('catering.maxGuestsPerSlot, payments.cancellationPolicy');

    const opened = await patch({ 'catering.maxGuestsPerSlot': 100, 'payments.cancellationPolicy': 'Test policy', 'catering.onlineBookingEnabled': true }).expect(200);
    expect(opened.body).toMatchObject({ isBookingOpen: true, missingForBooking: [] });
    expect((await book()).cancellationPolicy).toBe('Test policy');
    expect(await t.prisma.auditLog.count({ where: { action: 'setting.changed' } })).toBe(6);
  });

  it('stays closed while customers have no way to sign in', async () => {
    const available = vi.spyOn(t.app.get(OtpSender), 'ways').mockResolvedValue({ sms: false, whatsapp: false });
    expect((await t.agent().get('/api/v1/bookings/window')).body).toMatchObject({ isOpen: false });
    expect(refused(await book({}, 409))).toBe('BOOKING_CLOSED');
    available.mockRestore();
    await book();
  });

  it('saves nothing when one setting is invalid', async () => {
    const admin = await t.signInStaff('ADMIN');
    await admin.patch('/api/v1/admin/settings').send({ values: { 'catering.maxGuests': 500, 'catering.maxGuestsPerSlot': -1, nope: 1 } }).expect(400);
    expect((await admin.get('/api/v1/admin/settings')).body).toMatchObject({ values: { 'catering.maxGuests': 2000 } });
  });

  it('lets the owner set up swaps and extras, with a price every time', async () => {
    const admin = await t.signInStaff('ADMIN');
    const path = '/api/v1/admin/menus/bagara-special';
    interface Menu { items: { id: string; name: string; swaps: { id: string }[] }[]; dishes: { id: string; name: string }[]; addons: { id: string }[] }
    const menu = (await admin.get(path).expect(200)).body as Menu;
    const menuItemId = menu.items.find((i) => i.name === 'Tomato Pappu')!.id;
    const replacementDishId = menu.dishes.find((d) => d.name === 'Pappu (Dal)')!.id;

    await admin.post(`${path}/swaps`).send({ menuItemId, replacementDishId }).expect(400);
    await admin.post(`${path}/swaps`).send({ menuItemId, replacementDishId, extraPerPerson: '10' }).expect(201);
    await admin.post(`${path}/swaps`).send({ menuItemId, replacementDishId, extraPerPerson: '12' }).expect(409);
    await admin.patch(path).send({ isCustomizable: true, customizationMinGuests: 60 }).expect(200);
    const offered = (await t.agent().get('/api/v1/catering/menus/bagara-special/customization')).body as CustomizationResponse;
    expect(offered.swaps).toMatchObject([{ name: 'Tomato Pappu', options: [{ name: 'Pappu (Dal)', extraPerPerson: '10.00', minGuests: 60 }] }]);

    const after = (await admin.get(path)).body as Menu;
    const swapId = after.items.flatMap((i) => i.swaps)[0]!.id;
    await admin.delete(`${path}/swaps/${swapId}`).expect(200);
    await admin.patch(path).send({ isCustomizable: false, customizationMinGuests: null }).expect(200);
  });
});

describe('without a payment provider', () => {
  it('takes the booking, says how to pay instead, and never pretends that money arrived', async () => {
    const closed = await startApp({ PAYMENT_PROVIDER: 'none' });
    try {
      const guest = await closed.signInCustomer('+919000000003');
      const { bookingNumber } = (await guest.post('/api/v1/bookings').send(request()).expect(201)).body as BookingResponse;
      const admin = await closed.signInStaff('ADMIN');
      await admin.patch('/api/v1/admin/settings').send({ values: { 'payments.instructions': 'Test instructions' } }).expect(200);
      await admin.patch(`/api/v1/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);
      const due = await guest.get(`/api/v1/payments/due?reference=${bookingNumber}`).expect(200);
      expect(due.body).toMatchObject({ isAvailable: false, purpose: 'BOOKING_FULL', amount: '12000.00', instructions: 'Test instructions' });
      expect(refused((await guest.post('/api/v1/payments').send({ reference: bookingNumber }).expect(409)).body)).toBe('PAYMENT_CLOSED');
      expect((await guest.get(`/api/v1/bookings/${bookingNumber}`)).body).toMatchObject({ status: 'AWAITING_PAYMENT', amountPaid: '0.00' });
      await admin.patch('/api/v1/admin/settings').send({ values: { 'payments.instructions': null } }).expect(200);
    } finally {
      await closed.app.close();
    }
  });
});

it('has time for a database that is far away', { timeout: 15_000 }, async () => {
  const slow = t.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_sleep(5.5)`;
    return tx.booking.count();
  });
  await expect(slow).resolves.toBe(0);
});

it('keeps the point on the map of a chosen address, and refuses half of one', async () => {
  const venue = { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050', latitude: 17.495123, longitude: 78.325456 };
  expect((await book({ venue })).venue).toMatchObject(venue);
  await book({ venue: { ...venue, longitude: undefined } }, 400);
  await book({ venue: { ...venue, latitude: 91 } }, 400);
  await book({ venue: { ...venue, latitude: '17.4' } }, 400);
});
