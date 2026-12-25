import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_MENU, loadDemoData } from '../prisma/demo-data.js';
import type { BookingResponse, DayResponse } from '../src/bookings/bookings.dto.js';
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

const request = (overrides: object = {}) => ({
  idempotencyKey: randomUUID(),
  menuSlug: 'festive-veg-spread',
  guestCount: 50,
  swapOptionIds: [] as string[],
  addonIds: [] as string[],
  eventDate: DATE,
  slot: 'LUNCH',
  contact: { name: 'Test Customer', phone: '9000000001', email: '' },
  venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
  needs: { lessSpice: true, jainFood: false, hasLiftAccess: true, floorNumber: '3' },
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
    expect(days).toEqual([{ date: DATE, slots: [{ slot: 'LUNCH', status: 'AVAILABLE' }, { slot: 'DINNER', status: 'AVAILABLE' }] }]);

    // 120 guests × (₹290 + ₹15 swap) + ₹1,500 flat extra = ₹38,100; a 25% advance is ₹9,525.
    const choice = { menuSlug: DEMO_MENU, guestCount: 120, swapOptionIds: [options.swap], addonIds: [options.addon] };
    const quote = (await t.agent().post('/api/v1/bookings/quote').send(choice).expect(200)).body as Record<string, string>;
    expect(quote).toMatchObject({ pricePerPerson: '305.00', additionalCharges: '1500.00', totalAmount: '38100.00', advanceAmount: '9525.00', balanceAmount: '28575.00' });

    const booking = await book({ ...choice, expectedTotal: quote.totalAmount });
    expect(booking).toMatchObject({ status: 'PENDING', canCancel: true, amountPaid: '0.00', needs: { lessSpice: true, floorNumber: '3' } });
    expect(booking.bookingNumber).toMatch(/^ZB-[2-9A-HJ-NP-Z]{8}$/);
    const dishes = booking.courses.flatMap((c) => c.dishes);
    expect(dishes).toContain('Guthuvankaya Curry');
    expect(dishes).toContain('Sample live counter');
    expect(dishes).not.toContain('Veg Curry');
    expect(await ledger()).toMatchObject({ bookedCount: 1, bookedGuests: 120 });

    const staff = await t.signInStaff('STAFF');
    const path = `/api/v1/admin/bookings/${booking.bookingNumber}`;
    await staff.post(`${path}/notes`).send({ body: 'Internal remark' }).expect(200);
    for (const status of ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) await staff.patch(`${path}/status`).send({ status }).expect(200);

    const res = await customer.get(`/api/v1/bookings/${booking.bookingNumber}`).expect(200);
    const seen = res.body as BookingResponse;
    expect(seen.timeline.map((e) => e.status)).toEqual(['PENDING', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(res.text).not.toContain('Internal remark');
    expect((await customer.get('/api/v1/bookings')).body).toHaveLength(1);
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
    await book({ slot: 'DINNER' });
    await admin.put(`/api/v1/admin/availability/${DATE}/LUNCH`).send({ ...limits, isBlocked: false, maxGuests: 40 }).expect(200);
    expect(refused(await book({}, 409))).toBe('SLOT_FULL');
  });

  it('limits how many unconfirmed requests one customer can hold', async () => {
    for (let i = 0; i < 3; i++) await book({ eventDate: addDays(DATE, i) });
    expect(refused(await book({ eventDate: addDays(DATE, 4) }, 409))).toBe('TOO_MANY_PENDING');
  });
});

describe('rules checked on the server', () => {
  it.each([
    ['too few guests', { guestCount: 9, expectedTotal: '2160.00' }, 422, 'TOO_FEW_GUESTS'],
    ['too many guests', { guestCount: 201, expectedTotal: '48240.00' }, 422, 'TOO_MANY_GUESTS'],
    ['a total that is not ours', { expectedTotal: '1.00' }, 409, 'PRICE_CHANGED'],
    ['less than 48 hours', { eventDate: addDays(businessDay('Asia/Kolkata'), 1) }, 409, 'SLOT_TOO_SOON'],
    ['a past date', { eventDate: '2020-01-01' }, 409, 'SLOT_TOO_SOON'],
    ['a date beyond the calendar', { eventDate: addDays(DATE, 400) }, 409, 'SLOT_TOO_FAR'],
    ['a date that does not exist', { eventDate: '2027-02-30' }, 400, 'VALIDATION_FAILED'],
    ['an unknown menu', { menuSlug: 'nope' }, 422, 'MENU_UNAVAILABLE'],
    ['the policy not accepted', { acceptedPolicy: false }, 400, 'VALIDATION_FAILED'],
    ['a price sent by the browser', { totalAmount: '1.00' }, 400, 'VALIDATION_FAILED'],
    ['a missing address', { venue: undefined }, 400, 'VALIDATION_FAILED'],
    ['an invalid PIN code', { venue: { addressLine: 'x', city: 'y', pincode: '012345' } }, 400, 'VALIDATION_FAILED'],
  ])('refuses %s', async (_name, overrides, status, code) => {
    expect(refused(await book(overrides, status))).toBe(code);
    expect(await t.prisma.booking.count()).toBe(0);
    expect((await ledger())?.bookedCount ?? 0).toBe(0);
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
    const staff = await t.signInStaff('STAFF');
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
    const available = vi.spyOn(t.app.get(OtpSender), 'isAvailable', 'get').mockReturnValue(false);
    expect((await t.agent().get('/api/v1/bookings/window')).body).toMatchObject({ isOpen: false });
    expect(refused(await book({}, 409))).toBe('BOOKING_CLOSED');
    available.mockRestore();
    await book();
  });

  it('saves nothing when one setting is invalid', async () => {
    const admin = await t.signInStaff('ADMIN');
    await admin.patch('/api/v1/admin/settings').send({ values: { 'catering.maxGuests': 500, 'catering.maxGuestsPerSlot': -1, nope: 1 } }).expect(400);
    expect((await admin.get('/api/v1/admin/settings')).body).toMatchObject({ values: { 'catering.maxGuests': 200 } });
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
