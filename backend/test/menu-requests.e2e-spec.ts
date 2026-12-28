import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEMO_MENU, loadDemoData } from '../prisma/demo-data.js';
import type { BookingResponse } from '../src/bookings/bookings.dto.js';
import type { CustomizationResponse } from '../src/catering/catering.responses.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import type { DueResponse } from '../src/payments/payments.dto.js';
import { startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let staff: Agent;

beforeAll(async () => {
  // Customers can pay online, and pay at once unless something has to be looked at first.
  t = await startApp({ PAYMENT_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_WEBHOOK_SECRET: 'secret' });
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  await setting('payments.reviewBookingsFirst', false);
  customer = await t.signInCustomer('+919000000061');
  staff = await t.signInStaff('STAFF');
});
afterAll(async () => {
  await t.reset();
  await t.prisma.businessSetting.deleteMany({ where: { key: 'payments.reviewBookingsFirst' } });
  await t.app.close();
});

const setting = (key: string, value: boolean) => t.prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;
const book = async (overrides: object = {}, status = 201) => {
  const body = {
    idempotencyKey: randomUUID(), menuSlug: 'festive-veg-spread', guestCount: 50, swapOptionIds: [], addonIds: [],
    eventDate: addDays(businessDay('Asia/Kolkata'), 10), slot: 'LUNCH', deliverySlot: '12:00-12:30',
    contact: { name: 'Test Customer', phone: '9000000061', email: 'test@example.com' },
    venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
    needs: { lessSpice: false, jainFood: false }, expectedTotal: '12000.00', acceptedPolicy: true, ...overrides,
  };
  return (await customer.post(`${V1}/bookings`).send(body).expect(status)).body as BookingResponse;
};
const seen = async (number: string) => (await customer.get(`${V1}/bookings/${number}`).expect(200)).body as BookingResponse;
const due = async (number: string) => (await customer.get(`${V1}/payments/due?reference=${number}`).expect(200)).body as DueResponse;
const decide = (number: string, body: object, as = staff) => as.post(`${V1}/admin/bookings/${number}/menu-request`).send({ decision: 'APPROVED', changes: [], charges: [], ...body });
const move = (number: string, status: string) => staff.patch(`${V1}/admin/bookings/${number}/status`).send({ status });
const dishesOf = ({ courses }: Pick<BookingResponse, 'courses'>) => courses.flatMap((course) => course.dishes);
/** The dishes of the menu as anybody sees them. */
const packageOf = async (slug: string) => ((await t.agent().get(`${V1}/catering/menus/${slug}`).expect(200)).body as { dishes: { name: string }[] }).dishes.map((d) => d.name);

describe('a booking with menu changes', () => {
  it('keeps the package and its price until staff approve, then shows the final menu and price before payment', async () => {
    const dishes = await packageOf('festive-veg-spread');
    const [first, second, third] = dishes as [string, string, string];
    const asked = { changes: [{ dish: first, replacement: null }, { dish: second, replacement: 'Paneer Curry' }], requirements: 'No garlic, please' };
    const booking = await book({ menuRequest: { ...asked, changes: [{ dish: first }, { dish: second, replacement: ' Paneer Curry ' }] } });
    const { bookingNumber: number } = booking;
    // Other bookings go straight to payment. This one waits, and a removed dish takes nothing off.
    expect(booking).toMatchObject({ status: 'PENDING', isMenuWaiting: true, totalAmount: '12000.00', menuRequest: { state: 'PENDING', asked, agreed: null, charges: [], note: null, decidedAt: null } });
    expect(dishesOf(booking)).toEqual(dishes);
    expect(await due(number)).toMatchObject({ amount: null });

    const list = (await staff.get(`${V1}/admin/bookings`).expect(200)).body as { bookings: BookingResponse[] };
    expect(list.bookings).toMatchObject([{ bookingNumber: number, isMenuWaiting: true }]);
    expect((await staff.get(`${V1}/admin/bookings/${number}`).expect(200)).body).toMatchObject({ menuRequest: { asked }, nextStatuses: ['CANCELLED'] });
    for (const status of ['AWAITING_PAYMENT', 'CONFIRMED']) expect(codeOf((await move(number, status).expect(409)).body)).toBe('MENU_REQUEST_OPEN');

    // Staff keep the first dish, replace two, and charge for it: 50 × (₹240 + ₹12.50) + ₹800.
    const changes = [{ dish: second, replacement: 'Paneer Curry' }, { dish: third, replacement: 'Veg Pulao' }];
    const charges = [{ name: 'Paneer', chargeType: 'PER_PERSON', price: '12.50' }, { name: 'Special cook', chargeType: 'FLAT', price: '800.00' }];
    const decision = { changes, charges, requirements: 'No garlic', note: `We keep ${first}.` };
    await decide(number, decision).expect(200);
    const approved = await seen(number);
    expect(approved).toMatchObject({ status: 'PENDING', isMenuWaiting: false, totalAmount: '13425.00', balanceAmount: '13425.00', price: { basePricePerPerson: '240.00', pricePerPerson: '252.50', additionalCharges: '800.00', advanceAmount: '13425.00' } });
    expect(approved.menuRequest).toMatchObject({ state: 'APPROVED', asked, agreed: { changes, requirements: 'No garlic' }, note: `We keep ${first}.` });
    expect(approved.menuRequest!.charges).toHaveLength(2);
    expect(approved.menuRequest!.charges).toEqual(expect.arrayContaining(charges));
    expect(dishesOf({ courses: approved.menuRequest!.package })).toEqual(dishes);
    expect(new Set(dishesOf(approved))).toEqual(new Set(dishes.map((d) => (d === second ? 'Paneer Curry' : d === third ? 'Veg Pulao' : d))));

    await move(number, 'AWAITING_PAYMENT').expect(200);
    expect(await due(number)).toMatchObject({ amount: '13425.00' });
    // The customer has seen this price, so it stays.
    expect(codeOf((await decide(number, {}).expect(409)).body)).toBe('MENU_REQUEST_CLOSED');
    await move(number, 'CONFIRMED').expect(200);
    expect(await seen(number)).toMatchObject({ status: 'CONFIRMED', totalAmount: '13425.00', menuRequest: { state: 'APPROVED' } });
    expect(await t.prisma.auditLog.findMany({ where: { action: 'booking.menu_decided' } })).toMatchObject([{ before: { state: 'PENDING', totalAmount: '12000' }, after: { state: 'APPROVED', totalAmount: '13425' } }]);
  });

  it('starts from the original package each time staff decide', async () => {
    const dishes = await packageOf('festive-veg-spread');
    const { bookingNumber: number } = await book({ menuRequest: { changes: [{ dish: dishes[0] }] } });
    const changes = [{ dish: dishes[0] }];
    for (const price of ['10', '20']) await decide(number, { changes, charges: [{ name: 'Extra work', chargeType: 'PER_PERSON', price }] }).expect(200);
    expect(await seen(number)).toMatchObject({ totalAmount: '13000.00', price: { lines: [{ name: 'Extra work', totalPrice: '1000.00' }] } });
    expect(dishesOf(await seen(number))).not.toContain(dishes[0]);

    expect(codeOf((await decide(number, { decision: 'REJECTED', changes, charges: [] }).expect(400)).body)).toBe('REASON_REQUIRED');
    await decide(number, { decision: 'REJECTED', changes, charges: [{ name: 'Ignored', chargeType: 'FLAT', price: '5' }], note: 'The kitchen cooks this for everyone.' }).expect(200);
    const rejected = await seen(number);
    expect(rejected).toMatchObject({ totalAmount: '12000.00', price: { lines: [], pricePerPerson: '240.00' }, menuRequest: { state: 'REJECTED', agreed: null, charges: [], note: 'The kitchen cooks this for everyone.' } });
    expect(dishesOf(rejected)).toEqual(dishes);
    // The customer may go on with the original package, or not.
    await move(number, 'AWAITING_PAYMENT').expect(200);
    expect(await due(number)).toMatchObject({ amount: '12000.00' });
  });

  it('keeps swaps, extras and delivery that have their own price', async () => {
    const { body } = (await t.agent().get(`${V1}/catering/menus/${DEMO_MENU}/customization`)) as { body: CustomizationResponse };
    await t.prisma.deliveryPincode.create({ data: { pincode: '500050', distanceKm: '10' } });
    const choice = { menuSlug: DEMO_MENU, guestCount: 120, swapOptionIds: [body.swaps[0]!.options[0]!.id], addonIds: [body.addons[0]!.id] };
    const quote = (await t.agent().post(`${V1}/bookings/quote`).send({ ...choice, pincode: '500050' }).expect(200)).body as { totalAmount: string };
    // An extra is unticked instead, and a dish that was swapped is no longer there.
    for (const dish of ['Sample live counter', 'Veg Curry']) expect(codeOf(await book({ ...choice, expectedTotal: quote.totalAmount, menuRequest: { changes: [{ dish }] } }, 422))).toBe('MENU_REQUEST_OUTDATED');
    const booking = await book({ ...choice, expectedTotal: quote.totalAmount, menuRequest: { changes: [{ dish: 'Guthuvankaya Curry', replacement: 'Dal' }] } });
    await decide(booking.bookingNumber, { changes: [{ dish: 'Guthuvankaya Curry', replacement: 'Dal' }], charges: [{ name: 'Dal', chargeType: 'FLAT', price: '100' }] }).expect(200);
    const after = await seen(booking.bookingNumber);
    expect(Number(after.totalAmount)).toBe(Number(quote.totalAmount) + 100);
    expect(after.price.delivery).toEqual(booking.price.delivery);
    expect(after.price.lines).toHaveLength(3);
    expect(dishesOf(after)).toEqual(expect.arrayContaining(['Dal', 'Sample live counter']));
    expect(dishesOf(after)).not.toContain('Guthuvankaya Curry');
    await move(booking.bookingNumber, 'CONFIRMED').expect(200);
  });
});

describe('refusals', () => {
  it('protect the menu and the price', async () => {
    const dishes = await packageOf('festive-veg-spread');
    const dish = dishes[0];
    for (const menuRequest of [{ changes: [{ dish: 'Pizza' }] }, { changes: [{ dish }, { dish, replacement: 'Dal' }] }]) expect(codeOf(await book({ menuRequest }, 422))).toBe('MENU_REQUEST_OUTDATED');
    expect(codeOf(await book({ menuRequest: { changes: dishes.map((d) => ({ dish: d })) } }, 422))).toBe('MENU_EMPTY');
    for (const menuRequest of [{ changes: [{ dish, replacement: ' ' }] }, { changes: [{ dish, price: '1' }] }, { changes: [], requirements: 'x'.repeat(1001) }, { changes: 'none' }]) await book({ menuRequest }, 400);
    expect(await t.prisma.booking.count()).toBe(0);

    const { bookingNumber: number } = await book({ menuRequest: { changes: [{ dish }] } });
    for (const price of ['-5', '1e3', '', '5.555']) await decide(number, { charges: [{ name: 'Discount', chargeType: 'FLAT', price }] }).expect(400);
    for (const changes of [[{ dish: 'Pizza' }], dishes.map((d) => ({ dish: d }))]) await decide(number, { changes }).expect(422);
    expect(codeOf((await decide(number, { charges: [{ name: 'Too much', chargeType: 'PER_PERSON', price: '99999999' }] }).expect(422)).body)).toBe('PRICE_TOO_HIGH');
    // Nobody but staff decides.
    await decide(number, { charges: [] }, customer).expect(403);
    await decide(number, { charges: [] }, t.agent()).expect(401);
    expect(await seen(number)).toMatchObject({ totalAmount: '12000.00', menuRequest: { state: 'PENDING' } });
    await customer.post(`${V1}/bookings/${number}/cancel`).expect(200);
    expect(await seen(number)).toMatchObject({ status: 'CANCELLED', isMenuWaiting: false });
    expect(codeOf((await decide(number, {}).expect(409)).body)).toBe('MENU_REQUEST_CLOSED');
  });

  it('leave bookings without changes as they were', async () => {
    await t.prisma.deliveryPincode.create({ data: { pincode: '500050', distanceKm: '10' } }); // ₹100
    for (const menuRequest of [undefined, { changes: [] }, { changes: [], requirements: '  ' }]) {
      const booking = await book({ menuRequest, expectedTotal: '12100.00' });
      expect(booking).toMatchObject({ status: 'AWAITING_PAYMENT', isMenuWaiting: false, menuRequest: null });
      expect(codeOf((await decide(booking.bookingNumber, {}).expect(409)).body)).toBe('NO_MENU_REQUEST');
      await customer.post(`${V1}/bookings/${booking.bookingNumber}/cancel`).expect(200);
    }
  });

  it('of two decisions and a payment request at once leave one clear price', async () => {
    const dish = (await packageOf('festive-veg-spread'))[0];
    const { bookingNumber: number } = await book({ menuRequest: { changes: [{ dish }] } });
    const charge = (price: string) => decide(number, { changes: [{ dish }], charges: [{ name: 'Extra', chargeType: 'FLAT', price }] });
    const results = await Promise.all([charge('100'), charge('200')]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const { totalAmount, price } = await seen(number);
    expect(['12100.00', '12200.00']).toContain(totalAmount);
    expect(price.lines).toHaveLength(1);
    await move(number, 'CONFIRMED').expect(200);
  });
});

describe('the lists of staff', () => {
  it('show changed menus apart, and those still to be decided on', async () => {
    const listed = async (menu: string) => ((await staff.get(`${V1}/admin/bookings?menu=${menu}`).expect(200)).body as { bookings: { bookingNumber: string }[] }).bookings.map((b) => b.bookingNumber).sort();
    const { bookingNumber: plain } = await book();
    const { bookingNumber: changed } = await book({ menuRequest: { changes: [], requirements: 'No garlic' } });
    const { bookingNumber: own } = await book({ menuSlug: undefined, ownMenu: { dishes: ['White Rice'], others: [] }, expectedTotal: '0.00', eventDate: addDays(businessDay('Asia/Kolkata'), 11) });
    expect(await listed('CHANGED')).toEqual([changed, own].sort());
    expect(await listed('WAITING')).toEqual([changed, own].sort());
    await decide(changed, {}).expect(200);
    expect(await listed('WAITING')).toEqual([own]);
    await staff.patch(`${V1}/admin/bookings/${own}/status`).send({ status: 'CANCELLED', note: 'Sorry' }).expect(200);
    expect(await listed('WAITING')).toEqual([]);
    expect(await listed('CHANGED')).toEqual([changed, own].sort());
    expect(await listed('CHANGED')).not.toContain(plain);
    await staff.get(`${V1}/admin/bookings?menu=OTHER`).expect(400);
  });
});

describe('a menu of the customer’s own dishes', () => {
  const ownMenu = { dishes: ['Paneer Curry', 'White Rice'], others: [' Gongura Pappu '] };
  const own = (overrides: object = {}, status = 201) => book({ menuSlug: undefined, ownMenu, expectedTotal: '0.00', ...overrides }, status);

  it('has no price, and cannot be paid or confirmed, until staff set one', async () => {
    const window = (await t.agent().get(`${V1}/bookings/window`).expect(200)).body as object;
    expect(window).toMatchObject({ takesOwnMenus: true });
    const quote = (await t.agent().post(`${V1}/bookings/quote`).send({ ownMenu, guestCount: 50, swapOptionIds: [], addonIds: [] }).expect(200)).body as object;
    expect(quote).toMatchObject({ totalAmount: '0.00', dishes: ['White Rice', 'Paneer Curry', 'Gongura Pappu'] });

    const booking = await own({ menuRequest: { changes: [], requirements: 'Less oil' } });
    const { bookingNumber: number } = booking;
    expect(booking).toMatchObject({
      status: 'PENDING', menuName: 'Own menu', isMenuWaiting: true, isPriceOpen: true, totalAmount: '0.00',
      menuRequest: { state: 'PENDING', isOwn: true, asked: { changes: [], requirements: 'Less oil' } },
      courses: [{ name: 'Rice', dishes: ['White Rice'] }, { name: 'Curries', dishes: ['Paneer Curry'] }, { name: 'Other dishes', dishes: ['Gongura Pappu'] }],
    });
    expect(await due(number)).toMatchObject({ amount: null });
    for (const status of ['AWAITING_PAYMENT', 'CONFIRMED']) expect(codeOf((await move(number, status).expect(409)).body)).toBe('MENU_REQUEST_OPEN');

    expect(codeOf((await decide(number, {}).expect(422)).body)).toBe('PRICE_REQUIRED');
    expect(codeOf((await decide(number, { charges: [{ name: 'Menu', chargeType: 'PER_PERSON', price: '0.00' }] }).expect(422)).body)).toBe('PRICE_REQUIRED');
    expect(codeOf((await decide(number, { decision: 'REJECTED', note: 'No' }).expect(409)).body)).toBe('NO_PACKAGE');
    await decide(number, { changes: [{ dish: 'Gongura Pappu', replacement: 'Tomato Pappu' }], charges: [{ name: 'Your menu', chargeType: 'PER_PERSON', price: '180.00' }] }).expect(200);
    const priced = await seen(number);
    expect(priced).toMatchObject({ isPriceOpen: false, isMenuWaiting: false, totalAmount: '9000.00' });
    expect(dishesOf(priced)).toEqual(['White Rice', 'Paneer Curry', 'Tomato Pappu']);
    await move(number, 'AWAITING_PAYMENT').expect(200);
    expect(await due(number)).toMatchObject({ amount: '9000.00' });

    // What stands in for a menu is never on sale, nor listed for staff.
    await own();
    expect(await t.prisma.cateringMenu.count({ where: { slug: '_own' } })).toBe(1);
    await t.agent().get(`${V1}/catering/menus/_own`).expect(404);
    expect(JSON.stringify((await (await t.signInStaff('ADMIN')).get(`${V1}/admin/menus`).expect(200)).body)).not.toContain('Own menu');
  });

  it('is refused with a reason when it makes no sense', async () => {
    const refused = async (overrides: object, status = 422) => codeOf(await own(overrides, status));
    expect(await refused({ ownMenu: { dishes: ['Pizza'], others: [] } })).toBe('DISH_UNAVAILABLE');
    expect(await refused({ ownMenu: { dishes: [], others: [] } })).toBe('MENU_EMPTY');
    expect(await refused({ ownMenu: { dishes: ['White Rice'], others: ['white rice'] } })).toBe('DISH_CHOSEN_TWICE');
    expect(await refused({ menuSlug: 'festive-veg-spread' })).toBe('MENU_CHOICE_INVALID');
    expect(await refused({ guestCount: 1 })).toBe('TOO_FEW_GUESTS');
    expect(await refused({ menuRequest: { changes: [{ dish: 'White Rice' }] } })).toBe('MENU_REQUEST_INVALID');
    expect(await refused({ expectedTotal: '10.00' }, 409)).toBe('PRICE_CHANGED');
    for (const wrong of [null, undefined, { dishes: ['White Rice'] }, { dishes: [], others: [' '] }]) await own({ ownMenu: wrong }, 400);
    expect(await t.prisma.booking.count()).toBe(0);
  });
});
