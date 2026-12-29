import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import { startApp, STAFF_PASSWORD, type Agent } from './helpers.js';

const V1 = '/api/v1';
const PHOTO = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
const today = businessDay('Asia/Kolkata');
let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let staff: Agent;
let owner: Agent;
let superAdmin: Agent;

beforeAll(async () => {
  t = await startApp({ CLOUDINARY_CLOUD_NAME: 'our-cloud', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'cloud-secret' });
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  await t.prisma.businessSetting.update({ where: { key: 'payments.onlineEnabled' }, data: { value: false } });
  [customer, staff, owner, superAdmin] = await Promise.all([t.signInCustomer('+919000000051'), t.signInStaff('STAFF'), t.signInStaff('ADMIN'), t.signInStaff('SUPER_ADMIN')]);
});
afterAll(async () => {
  await t.reset();
  await t.app.close();
});

const code = (res: { body: unknown }) => (res.body as { error: { code: string } }).error.code;
const id = () => t.prisma.user.findFirstOrThrow({ where: { phone: '+919000000051' } }).then((u) => u.id);

async function book(): Promise<string> {
  const body = {
    idempotencyKey: randomUUID(), menuSlug: 'festive-veg-spread', guestCount: 50, swapOptionIds: [], addonIds: [],
    eventDate: addDays(today, 10), slot: 'LUNCH', deliverySlot: '12:00-12:30', contact: { name: 'Asha', phone: '9000000051' },
    venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
    needs: { lessSpice: false, jainFood: false }, expectedTotal: '12000.00', acceptedPolicy: true,
  };
  return ((await customer.post(`${V1}/bookings`).send(body).expect(201)).body as { bookingNumber: string }).bookingNumber;
}
async function order(): Promise<string> {
  const { id: variantId } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
  await customer.post(`${V1}/cart/items`).send({ variantId, quantity: 2 }).expect(200);
  const { total } = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local }).expect(200)).body as { total: string };
  const body = { idempotencyKey: randomUUID(), contact: { name: 'Asha', phone: '9000000051' }, address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: demoPincodes.local }, expectedTotal: total, acceptedPolicy: true };
  return ((await customer.post(`${V1}/orders`).send(body).expect(201)).body as { orderNumber: string }).orderNumber;
}
const pay = (reference: string, amount: string) => owner.post(`${V1}/admin/payments`).send({ id: randomUUID(), reference, amount, method: 'cash' }).expect(200);

describe('menus and dishes', () => {
  const menu = { name: 'Test menu', categoryId: null, pricePerPerson: '199.50', minGuests: 20, maxGuests: null, isFeatured: false, sortOrder: 90, imageUrl: PHOTO, imageAlt: 'A plate' };
  type Menu = { slug: string; items: { dishId: string; name: string; id: string }[]; dishes: { id: string; name: string }[] };

  it('are made, filled, shown, changed and hidden by the owner', async () => {
    const made = (await owner.post(`${V1}/admin/menus`).send(menu).expect(201)).body as Menu;
    expect(made).toMatchObject({ slug: 'test-menu', isActive: false, pricePerPerson: '199.50' });
    const path = `${V1}/admin/menus/test-menu`;
    expect(code(await owner.patch(`${path}/status`).send({ isActive: true }).expect(422))).toBe('MENU_EMPTY');
    await t.agent().get(`${V1}/catering/menus/test-menu`).expect(404);

    const [a, b, c] = made.dishes.map((d) => d.id);
    await owner.put(`${path}/dishes`).send({ dishIds: [a, b] }).expect(200);
    await owner.patch(`${path}/status`).send({ isActive: true }).expect(200);
    expect((await t.agent().get(`${V1}/catering/menus/test-menu`).expect(200)).body).toMatchObject({ pricePerPerson: '199.50', image: { url: PHOTO, alt: 'A plate' }, category: null });

    // A dish that stays keeps its swaps.
    const item = (await t.prisma.menuItem.findFirstOrThrow({ where: { dishId: a, menu: { slug: 'test-menu' } } })).id;
    await owner.post(`${path}/swaps`).send({ menuItemId: item, replacementDishId: c, extraPerPerson: '5' }).expect(201);
    await owner.put(`${path}/dishes`).send({ dishIds: [a] }).expect(200);
    expect(await t.prisma.menuCustomizationOption.count({ where: { menuItemId: item } })).toBe(1);
    expect(code(await owner.put(`${path}/dishes`).send({ dishIds: [] }).expect(422))).toBe('MENU_EMPTY');

    const category = (await owner.post(`${V1}/admin/menu-categories`).send({ name: 'Test weddings', sortOrder: 5 }).expect(201)).body as { id: string; name: string }[];
    const categoryId = category.find((g) => g.name === 'Test weddings')!.id;
    await owner.put(path).send({ ...menu, categoryId, name: 'Test renamed', pricePerPerson: '210' }).expect(200);
    expect((await t.agent().get(`${V1}/catering/menus/test-menu`).expect(200)).body).toMatchObject({ name: 'Test renamed', pricePerPerson: '210.00', category: 'Test weddings' });
    await owner.patch(`${path}/status`).send({ isActive: false }).expect(200);
    await t.agent().get(`${V1}/catering/menus/test-menu`).expect(404);
    expect(await t.prisma.auditLog.count({ where: { entityType: 'menu', entityId: 'test-menu' } })).toBeGreaterThanOrEqual(6);
  });

  it('refuse nonsense', async () => {
    for (const bad of [{ pricePerPerson: '0' }, { pricePerPerson: '-5' }, { minGuests: 0 }, { imageUrl: 'https://evil.example/x.jpg' }, { name: '' }]) {
      await owner.post(`${V1}/admin/menus`).send({ ...menu, ...bad }).expect(400);
    }
    expect(code(await owner.post(`${V1}/admin/menus`).send({ ...menu, maxGuests: 10 }).expect(422))).toBe('GUESTS_INVALID');
    expect(code(await owner.post(`${V1}/admin/menus`).send({ ...menu, name: 'తెలుగు' }).expect(422))).toBe('NAME_UNUSABLE');
    await owner.post(`${V1}/admin/menus`).send(menu).expect(201);
    await owner.post(`${V1}/admin/menus`).send(menu).expect(409);
  });

  it('keep the price of bookings already made', async () => {
    const number = await book();
    const saved = (await owner.get(`${V1}/admin/menus/festive-veg-spread`).expect(200)).body as typeof menu;
    const { name, categoryId, minGuests, maxGuests, isFeatured, sortOrder } = saved;
    const save = (pricePerPerson: string) => owner.put(`${V1}/admin/menus/festive-veg-spread`).send({ name, categoryId, minGuests, maxGuests, isFeatured, sortOrder, description: (saved as { description?: string }).description, imageUrl: null, pricePerPerson }).expect(200);
    await save('300');
    expect((await customer.get(`${V1}/bookings/${number}`).expect(200)).body).toMatchObject({ totalAmount: '12000.00' });
    await save(saved.pricePerPerson);
  });

  it('let the owner add dishes and courses, and never empty a menu on sale', async () => {
    const courses = (await owner.post(`${V1}/admin/courses`).send({ name: 'Test course', sortOrder: 99 }).expect(201)).body as { id: string; name: string }[];
    const categoryId = courses.find((c) => c.name === 'Test course')!.id;
    const dish = { name: 'Test dish', categoryId, isPremium: true, isFeatured: false, rotatesDaily: false, isActive: true, imageUrl: null };
    const list = (await owner.post(`${V1}/admin/dishes`).send(dish).expect(201)).body as { id: string; name: string; course: string }[];
    const added = list.find((d) => d.name === 'Test dish')!;
    expect(added).toMatchObject({ course: 'Test course', isPremium: true, menus: [] });

    await owner.post(`${V1}/admin/menus`).send(menu).expect(201);
    await owner.put(`${V1}/admin/menus/test-menu/dishes`).send({ dishIds: [added.id] }).expect(200);
    await owner.patch(`${V1}/admin/menus/test-menu/status`).send({ isActive: true }).expect(200);
    expect(code(await owner.put(`${V1}/admin/dishes/${added.id}`).send({ ...dish, isActive: false }).expect(422))).toBe('MENU_EMPTY');
    await owner.patch(`${V1}/admin/menus/test-menu/status`).send({ isActive: false }).expect(200);
    await owner.put(`${V1}/admin/dishes/${added.id}`).send({ ...dish, isActive: false }).expect(200);
  });
});

describe('the daily menu', () => {
  it('is planned ahead, published, and marked when something runs out', async () => {
    const [a, b] = (await staff.get(`${V1}/admin/dishes`).expect(200)).body as { id: string; name: string }[];
    const day = addDays(today, 3);
    const items = [{ dishId: a!.id, isAvailable: true }, { dishId: b!.id, isAvailable: true }];
    await owner.put(`${V1}/admin/daily-menus/${day}`).send({ isPublished: false, note: 'test', items }).expect(200);
    const list = (await staff.get(`${V1}/admin/daily-menus?from=${day}&days=1`).expect(200)).body as { today: string; menus: unknown[] };
    expect(list).toMatchObject({ today, menus: [{ date: day, isPublished: false, items: [{ name: a!.name }, { name: b!.name }] }] });

    const before = (await staff.get(`${V1}/admin/daily-menus?from=${today}&days=1`)).body as { menus: { note?: string; isPublished: boolean; items: { dishId: string; isAvailable: boolean }[] }[] };
    const save = (body: object) => owner.put(`${V1}/admin/daily-menus/${today}`).send(body);
    await save({ isPublished: true, note: 'test', items: [items[0], { ...items[1], isAvailable: false }] }).expect(200);
    expect((await t.agent().get(`${V1}/catering/daily-menu/today`).expect(200)).body).toMatchObject({ isPublished: true, dishes: expect.arrayContaining([expect.objectContaining({ name: b!.name, isAvailable: false })]) as unknown });

    expect(code(await save({ isPublished: true, items: [] }).expect(422))).toBe('MENU_EMPTY');
    expect(code(await save({ isPublished: true, items: [{ dishId: randomUUID(), isAvailable: true }] }).expect(422))).toBe('DISH_HIDDEN');
    expect(code(await owner.put(`${V1}/admin/daily-menus/${addDays(today, -1)}`).send({ isPublished: false, items }).expect(422))).toBe('DAY_PAST');
    await owner.delete(`${V1}/admin/daily-menus/${day}`).expect(204);
    const [earlier] = before.menus;
    if (earlier) await save({ isPublished: earlier.isPublished, note: earlier.note, items: earlier.items.map(({ dishId, isAvailable }) => ({ dishId, isAvailable })) }).expect(200);
  });
});

describe('dates', () => {
  it('are closed and opened many at a time, keeping their own limits', async () => {
    const [from, to] = [addDays(today, 20), addDays(today, 22)];
    await owner.put(`${V1}/admin/availability/${from}/LUNCH`).send({ isBlocked: false, isHoliday: false, maxBookings: 7, maxGuests: null }).expect(200);
    const set = (body: object) => owner.post(`${V1}/admin/availability`).send({ from, to, slots: ['LUNCH', 'DINNER'], ...body });
    await set({ state: 'HOLIDAY', reason: 'Sankranti' }).expect(204);
    const list = async () => (await staff.get(`${V1}/admin/availability?from=${from}&days=3`).expect(200)).body as { isHoliday: boolean; maxBookings: number | null; reason?: string }[];
    expect(await list()).toHaveLength(6);
    expect((await list()).every((r) => r.isHoliday && r.reason === 'Sankranti')).toBe(true);
    await set({ state: 'OPEN' }).expect(204);
    expect((await list()).some((r) => r.isHoliday)).toBe(false);
    expect((await list()).filter((r) => r.maxBookings === 7)).toHaveLength(1);
    await set({ to: addDays(from, 200), state: 'CLOSED' }).expect(422);
    await set({ to: addDays(from, -1), state: 'CLOSED' }).expect(422);
    await staff.post(`${V1}/admin/availability`).send({ from, to, slots: ['LUNCH'], state: 'CLOSED' }).expect(403);
  });
});

describe('customers', () => {
  it('are found with their history, and a suspended one is out at once', async () => {
    const number = await book();
    const customerId = await id();
    const body = (await staff.get(`${V1}/admin/customers?search=${encodeURIComponent('90000 00051')}`).expect(200)).body as unknown;
    expect(body).toMatchObject({ total: 1, customers: [{ id: customerId, bookingCount: 1, status: 'ACTIVE' }] });
    expect((await staff.get(`${V1}/admin/customers/${customerId}`).expect(200)).body).toMatchObject({ bookings: [{ bookingNumber: number }], orders: [] });

    await staff.patch(`${V1}/admin/customers/${customerId}/status`).send({ status: 'SUSPENDED' }).expect(403);
    await owner.patch(`${V1}/admin/customers/${customerId}/status`).send({ status: 'SUSPENDED' }).expect(200);
    await customer.get(`${V1}/bookings`).expect(401);
    const { id: staffId } = await t.prisma.user.findUniqueOrThrow({ where: { email: 'staff@example.com' } });
    await owner.get(`${V1}/admin/customers/${staffId}`).expect(404);
    await owner.patch(`${V1}/admin/customers/${staffId}/status`).send({ status: 'SUSPENDED' }).expect(404);
    await owner.patch(`${V1}/admin/customers/${customerId}/status`).send({ status: 'ACTIVE' }).expect(200);
    await t.prisma.otpVerification.deleteMany();
    await t.signInCustomer('+919000000051');
  });
});

describe('staff accounts', () => {
  const login = (email: string, password: string) => t.agent().post(`${V1}/auth/staff/login`).send({ email, password });
  const person = { name: 'Ravi', email: 'Ravi@Example.com', role: 'STAFF', password: 'a long first password' };

  it('are managed by super admins only', async () => {
    for (const agent of [customer, staff, owner]) {
      await agent.get(`${V1}/admin/staff`).expect(403);
      await agent.post(`${V1}/admin/staff`).send(person).expect(403);
    }
    await t.agent().post(`${V1}/admin/staff`).send(person).expect(401);
    const res = await superAdmin.post(`${V1}/admin/staff`).send(person).expect(201);
    expect(res.text).not.toMatch(/password|argon/i);
    const ravi = (res.body as { id: string; email: string }[]).find((s) => s.email === 'ravi@example.com')!;
    expect(ravi).toMatchObject({ name: 'Ravi', role: 'STAFF', status: 'ACTIVE' });
    await superAdmin.post(`${V1}/admin/staff`).send(person).expect(409);
    await superAdmin.post(`${V1}/admin/staff`).send({ ...person, email: 'x@example.com', password: 'short' }).expect(400);
    await superAdmin.post(`${V1}/admin/staff`).send({ ...person, email: 'x@example.com', role: 'CUSTOMER' }).expect(400);

    await login('ravi@example.com', person.password).expect(204);
    await superAdmin.post(`${V1}/admin/staff/${ravi.id}/password`).send({ password: 'another long password' }).expect(204);
    await login('ravi@example.com', person.password).expect(401);
    await login('ravi@example.com', 'another long password').expect(204);
    await superAdmin.patch(`${V1}/admin/staff/${ravi.id}`).send({ role: 'STAFF', status: 'SUSPENDED' }).expect(200);
    await login('ravi@example.com', 'another long password').expect(401);
    expect(JSON.stringify(await t.prisma.auditLog.findMany({ where: { entityId: ravi.id } }))).not.toMatch(/argon2|long/);
  });

  it('cannot shut themselves out, nor turn customers into staff', async () => {
    const me = await t.prisma.user.findUniqueOrThrow({ where: { email: 'super_admin@example.com' } });
    expect(code(await superAdmin.patch(`${V1}/admin/staff/${me.id}`).send({ role: 'STAFF', status: 'ACTIVE' }).expect(422))).toBe('OWN_ACCOUNT');
    await superAdmin.patch(`${V1}/admin/staff/${await id()}`).send({ role: 'ADMIN', status: 'ACTIVE' }).expect(404);
  });

  it('lose access the moment their role changes', async () => {
    const { id: ownerId } = await t.prisma.user.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    await superAdmin.patch(`${V1}/admin/staff/${ownerId}`).send({ role: 'STAFF', status: 'ACTIVE' }).expect(200);
    await owner.get(`${V1}/admin/settings`).expect(401);
  });

  it('change their own password, which ends their other sessions', async () => {
    const other = await t.signInStaff('STAFF');
    const change = (current: string) => staff.post(`${V1}/auth/staff/password`).send({ current, password: 'a brand new password' });
    expect(code(await change('wrong').expect(422))).toBe('PASSWORD_WRONG');
    await change(STAFF_PASSWORD).expect(204);
    await staff.get(`${V1}/admin/bookings`).expect(200);
    await other.get(`${V1}/admin/bookings`).expect(401);
    await login('staff@example.com', 'a brand new password').expect(204);
    await customer.post(`${V1}/auth/staff/password`).send({ current: 'x', password: 'a brand new password' }).expect(403);
  });
});

describe('orders', () => {
  it('have their delivery details corrected until they leave', async () => {
    const number = await order();
    const details = { name: 'Asha R', phone: '9000000052', addressLine: '2 Other Street', landmark: 'Near the temple', instructions: 'Ring twice' };
    const save = () => owner.put(`${V1}/admin/orders/${number}/delivery`).send(details);
    expect((await save().expect(200)).body).toMatchObject({ canEditDelivery: true, contact: { name: 'Asha R', phone: '+919000000052' }, address: { addressLine: '2 Other Street', pincode: demoPincodes.local }, instructions: 'Ring twice' });
    await owner.put(`${V1}/admin/orders/${number}/delivery`).send({ ...details, pincode: '530001' }).expect(400);
    await owner.patch(`${V1}/admin/orders/${number}/status`).send({ status: 'CANCELLED', note: 'Test' }).expect(200);
    expect(code(await save().expect(409))).toBe('ORDER_LEFT');
  });
});

describe('dashboard and reports', () => {
  type Report = { days: { period: string; catering: string; snacks: string }[]; months: { period: string; catering: string }[] };

  it('count money that moved, less refunds, and what is still owed', async () => {
    const booking = await book();
    const cancelled = await book();
    const snacks = await order();
    await owner.patch(`${V1}/admin/bookings/${booking}/status`).send({ status: 'CONFIRMED' }).expect(200);
    await owner.patch(`${V1}/admin/bookings/${cancelled}/status`).send({ status: 'CANCELLED', note: 'Test' }).expect(200);
    await pay(booking, '3000');
    const { totalAmount } = await t.prisma.snackOrder.findUniqueOrThrow({ where: { orderNumber: snacks } });
    await pay(snacks, totalAmount.toFixed(2));
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { bookingId: { not: null } } });
    await owner.post(`${V1}/admin/payments/${payment.id}/refunds`).send({ id: randomUUID(), amount: '500', reason: 'Goodwill' }).expect(200);
    // Yesterday, one minute before midnight in India: another day there, though the same day in UTC terms may differ.
    const lateYesterday = new Date(Date.parse(`${today}T00:00:00+05:30`) - 60_000);
    await t.prisma.paymentTransaction.updateMany({ where: { payment: { orderId: { not: null } } }, data: { createdAt: lateYesterday } });

    const body = (await owner.get(`${V1}/admin/reports?from=${addDays(today, -2)}&to=${today}`).expect(200)).body as unknown;
    expect((body as Report).days).toEqual([
      { period: addDays(today, -2), catering: '0.00', snacks: '0.00' },
      { period: addDays(today, -1), catering: '0.00', snacks: totalAmount.toFixed(2) },
      { period: today, catering: '2500.00', snacks: '0.00' },
    ]);
    expect((body as Report).months).toHaveLength(12);
    expect((body as Report).months.at(-1)).toMatchObject({ period: today.slice(0, 7), catering: '2500.00' });
    expect(body).toMatchObject({
      bookings: { count: 1, cancelled: 1, guests: 50, value: '12000.00' },
      orders: { count: 1, cancelled: 0, packs: 2, value: totalAmount.toFixed(2) },
      menus: [{ name: 'Festive Veg Spread', bookings: 1, guests: 50, value: '12000.00' }],
      products: [{ packs: 2 }],
      outstanding: [{ reference: booking, total: '12000.00', balance: '9500.00' }],
    });

    const forOwner = (await owner.get(`${V1}/admin/dashboard`).expect(200)).body as { activity: unknown[] };
    expect(forOwner).toMatchObject({ today, bookings: { total: 2, pending: 0, confirmed: 1 }, orders: { total: 1, open: 1 }, money: { outstanding: '9500.00' }, upcoming: [{ bookingNumber: booking }], todaysEvents: [] });
    expect(forOwner.activity.length).toBeGreaterThan(3);
    expect((await staff.get(`${V1}/admin/dashboard`).expect(200)).body).toMatchObject({ money: null });

    await staff.get(`${V1}/admin/reports?from=${today}&to=${today}`).expect(403);
    await owner.get(`${V1}/admin/reports?from=${today}&to=${addDays(today, -1)}`).expect(422);
    await owner.get(`${V1}/admin/reports?from=2020-01-01&to=${today}`).expect(422);
    await owner.get(`${V1}/admin/reports?from=nonsense&to=${today}`).expect(400);
  });

  it('say what waits for staff, and find things', async () => {
    const booking = await book();
    const snacks = await order();
    expect((await staff.get(`${V1}/admin/attention`).expect(200)).body).toMatchObject({ bookings: 1, orders: 1, callbacks: 0 });
    const found = (await staff.get(`${V1}/admin/search?q=${encodeURIComponent('90000 00051')}`).expect(200)).body as { kind: string; id: string }[];
    expect(found.map((h) => h.kind)).toEqual(['BOOKING', 'ORDER', 'CUSTOMER']);
    expect(found.map((h) => h.id)).toEqual([booking, snacks, await id()]);
    await staff.get(`${V1}/admin/search?q=a`).expect(400);
    for (const path of ['attention', 'dashboard', 'search?q=asha', 'customers', 'daily-menus', 'dishes', 'uploads']) await customer.get(`${V1}/admin/${path}`).expect(403);
  });
});

describe('deleting', () => {
  const V = `${V1}/admin`;
  type Row = { id: string; name: string };
  const add = async (path: string, body: object) => ((await owner.post(`${V}/${path}`).send(body).expect(201)).body as Row[]).find((row) => row.name === (body as Row).name)!.id;
  const dish = { isPremium: false, isFeatured: false, rotatesDaily: false, isActive: true, imageUrl: null };
  const menu = { categoryId: null, pricePerPerson: '199.50', minGuests: 20, maxGuests: null, isFeatured: false, sortOrder: 90, imageUrl: null };

  it('takes dishes, menus and their categories away, and gives their names back', async () => {
    const course = await add('courses', { name: 'Test course', sortOrder: 90 });
    const kind = await add('menu-categories', { name: 'Test kind', sortOrder: 90 });
    const [first, second] = [await add('dishes', { ...dish, name: 'Test one', categoryId: course }), await add('dishes', { ...dish, name: 'Test two', categoryId: course })];
    await owner.post(`${V}/menus`).send({ ...menu, name: 'Test feast', categoryId: kind }).expect(201);
    await owner.put(`${V}/menus/test-feast/dishes`).send({ dishIds: [first, second] }).expect(200);
    await owner.patch(`${V}/menus/test-feast/status`).send({ isActive: true }).expect(200);
    await owner.put(`${V}/daily-menus/${today}`).send({ note: 'test', isPublished: true, items: [{ dishId: first, isAvailable: true }] }).expect(200);

    await owner.delete(`${V}/dishes/${first}`).expect(204);
    await owner.delete(`${V}/dishes/${first}`).expect(404);
    expect((await t.agent().get(`${V1}/catering/menus/test-feast`).expect(200)).text).not.toContain('Test one');
    expect((await owner.get(`${V}/daily-menus?from=${today}&days=1`).expect(200)).text).not.toContain('Test one');
    // The last dish of a menu on sale, and a course with dishes, have to stay.
    expect(code(await owner.delete(`${V}/dishes/${second}`).expect(422))).toBe('MENU_EMPTY');
    expect(code(await owner.delete(`${V}/courses/${course}`).expect(409))).toBe('CATEGORY_IN_USE');

    await owner.delete(`${V}/menu-categories/${kind}`).expect(204);
    expect((await owner.get(`${V}/menus/test-feast`).expect(200)).body).toMatchObject({ category: null, isActive: true });
    await owner.delete(`${V}/menus/test-feast`).expect(204);
    await t.agent().get(`${V1}/catering/menus/test-feast`).expect(404);
    expect((await owner.get(`${V}/menus`).expect(200)).text).not.toContain('Test feast');
    await owner.delete(`${V}/dishes/${second}`).expect(204);
    await owner.delete(`${V}/courses/${course}`).expect(204);

    const again = await add('courses', { name: 'Test course', sortOrder: 90 });
    await add('dishes', { ...dish, name: 'Test one', categoryId: again });
    expect((await owner.post(`${V}/menus`).send({ ...menu, name: 'Test feast' }).expect(201)).body).toMatchObject({ slug: 'test-feast' });
    // The same name again is refused, and says why. One that another menu had before gets an address of its own.
    const twice = await owner.post(`${V}/menus`).send({ ...menu, name: 'test Feast' }).expect(409);
    expect((twice.body as { error: object }).error).toMatchObject({ code: 'NAME_TAKEN', message: expect.stringContaining('You already have a menu called “Test feast”') as string });
    await owner.put(`${V}/menus/test-feast`).send({ ...menu, name: 'Renamed feast' }).expect(200);
    expect((await owner.post(`${V}/menus`).send({ ...menu, name: 'Test feast' }).expect(201)).body).toMatchObject({ slug: 'test-feast-2' });
    await owner.delete(`${V}/menus/test-feast-2`).expect(204);
    expect(await t.prisma.auditLog.count({ where: { action: { endsWith: '.deleted' } } })).toBe(6);
  });

  it('leaves the booking of a deleted menu as it was, and deletes a booking only when cancelled and without payment', async () => {
    const number = await book();
    const before = (await customer.get(`${V1}/bookings/${number}`).expect(200)).body as object;
    const { id: menuId, slug } = await t.prisma.cateringMenu.findUniqueOrThrow({ where: { slug: 'festive-veg-spread' } });
    try {
      await owner.delete(`${V}/menus/${slug}`).expect(204);
      const after = (await customer.get(`${V1}/bookings/${number}`).expect(200)).body as { price: object };
      expect(after).toMatchObject({ price: (before as { price: object }).price, bookingNumber: number });
      expect(code(await owner.delete(`${V}/bookings/${number}`).expect(409))).toBe('NOT_DELETABLE');
      await owner.patch(`${V}/bookings/${number}/status`).send({ status: 'CANCELLED', note: 'A test' }).expect(200);
      await owner.delete(`${V}/bookings/${number}`).expect(204);
      await customer.get(`${V1}/bookings/${number}`).expect(404);
    } finally {
      await t.prisma.cateringMenu.update({ where: { id: menuId }, data: { slug, deletedAt: null, isActive: true } });
    }
  });

  it('takes products, packs and snack categories away, but not from orders under way', async () => {
    const number = await order();
    const { productId, id: packId } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
    await owner.post(`${V}/products/${productId}/variants`).send({ label: 'Test pack', price: '10.00', isActive: true }).expect(201);
    await customer.post(`${V1}/cart/items`).send({ variantId: packId, quantity: 1 }).expect(200);
    const left = (await owner.delete(`${V}/products/${productId}/variants/${packId}`).expect(200)).body as { variants: { id: string }[] };
    expect(left.variants.map((v) => v.id)).not.toContain(packId);
    expect((await customer.get(`${V1}/cart`).expect(200)).text).not.toContain(packId);
    await owner.delete(`${V}/products/${productId}`).expect(204);
    await owner.get(`${V}/products/${productId}`).expect(404);
    await t.agent().get(`${V1}/snacks/products/sample-dry-mixture`).expect(404);

    expect((await customer.get(`${V1}/orders/${number}`).expect(200)).text).toContain('250 g');
    const stock = () => t.prisma.inventory.findUniqueOrThrow({ where: { variantId: packId } });
    expect((await stock()).reserved).toBe(2);
    expect(code(await owner.delete(`${V}/orders/${number}`).expect(409))).toBe('NOT_DELETABLE');
    await owner.patch(`${V}/orders/${number}/status`).send({ status: 'CANCELLED', note: 'A test' }).expect(200);
    expect((await stock()).reserved).toBe(0);
    await owner.delete(`${V}/orders/${number}`).expect(204);
    await customer.get(`${V1}/orders/${number}`).expect(404);

    const kind = await add('product-categories', { name: 'Test sweets', sortOrder: 90, isActive: true, photo: PHOTO });
    await owner.delete(`${V}/product-categories/${kind}`).expect(204);
    expect((await t.agent().get(`${V1}/settings/public`).expect(200)).text).not.toContain('test-sweets');
  });

  it('never deletes a booking or an order with a payment', async () => {
    const numbers = { bookings: await book(), orders: await order() };
    for (const [kind, number] of Object.entries(numbers)) {
      const { balanceAmount } = (await owner.get(`${V}/${kind}/${number}`).expect(200)).body as { balanceAmount: string };
      await pay(number, balanceAmount);
      await owner.patch(`${V}/${kind}/${number}/status`).send({ status: 'CANCELLED', note: 'A test' }).expect(200);
      expect(code(await owner.delete(`${V}/${kind}/${number}`).expect(409))).toBe('NOT_DELETABLE');
    }
  });

  it('shuts a deleted member of staff out, and lets them be added again', async () => {
    const person = { name: 'Ravi', email: 'ravi@example.com', role: 'ADMIN', password: STAFF_PASSWORD };
    const find = (body: unknown) => (body as { id: string; email: string }[]).find(({ email }) => email === person.email);
    const { id: personId } = find((await superAdmin.post(`${V}/staff`).send(person).expect(201)).body)!;
    const ravi = t.agent();
    const login = { email: person.email, password: person.password };
    await ravi.post(`${V1}/auth/staff/login`).send(login).expect(204);
    await owner.delete(`${V}/staff/${personId}`).expect(403);
    expect(find((await superAdmin.delete(`${V}/staff/${personId}`).expect(200)).body)).toBeUndefined();
    await ravi.get(`${V}/menus`).expect(401);
    await t.agent().post(`${V1}/auth/staff/login`).send(login).expect(401);
    expect(find((await superAdmin.post(`${V}/staff`).send({ ...person, role: 'STAFF' }).expect(201)).body)).toMatchObject({ id: personId, role: 'STAFF', status: 'ACTIVE' });
    await ravi.post(`${V1}/auth/staff/login`).send(login).expect(204);
    const me = await t.prisma.user.findUniqueOrThrow({ where: { email: 'super_admin@example.com' } });
    expect(code(await superAdmin.delete(`${V}/staff/${me.id}`).expect(422))).toBe('OWN_ACCOUNT');
  });
});

describe('photographs', () => {
  it('get a signature without the secret', async () => {
    const res = await owner.post(`${V1}/admin/uploads`).send({ folder: 'menus' }).expect(200);
    expect(res.body).toMatchObject({ url: 'https://api.cloudinary.com/v1_1/our-cloud/image/upload', fields: { folder: 'zodokarte/menus', allowed_formats: 'jpg,png,webp', api_key: '123', signature: expect.stringMatching(/^[0-9a-f]{40}$/) as string } });
    expect(res.text).not.toContain('cloud-secret');
    await owner.post(`${V1}/admin/uploads`).send({ folder: '../x' }).expect(400);
    await staff.post(`${V1}/admin/uploads`).send({ folder: 'menus' }).expect(403);
    expect((await owner.get(`${V1}/admin/uploads`).expect(200)).body).toEqual({ isConnected: true });
  });
});

describe('staff', () => {
  it('see bookings and orders, and can change nothing', async () => {
    const [booking, snacks] = [await book(), await order()];
    await staff.get(`${V1}/admin/bookings/${booking}`).expect(200);
    await staff.get(`${V1}/admin/orders/${snacks}`).expect(200);
    expect(code(await staff.patch(`${V1}/admin/bookings/${booking}/status`).send({ status: 'CONFIRMED' }).expect(403))).toBe('VIEW_ONLY');
    expect(code(await staff.post(`${V1}/admin/bookings/${booking}/notes`).send({ body: 'x' }).expect(403))).toBe('VIEW_ONLY');
    expect(code(await staff.patch(`${V1}/admin/orders/${snacks}/status`).send({ status: 'ACCEPTED' }).expect(403))).toBe('VIEW_ONLY');
    expect((await owner.get(`${V1}/admin/bookings/${booking}`)).body).toMatchObject({ status: 'PENDING', notes: [] });
  });
});

describe('offers, events and the switch for today’s menu', () => {
  const patch = (values: object) => owner.patch(`${V1}/admin/settings`).send({ values });
  const shown = async () => (await t.agent().get(`${V1}/settings/public`).expect(200)).body as Record<string, unknown>;
  const offer = { id: randomUUID(), title: 'Pongal offer', text: '10% off', imageUrl: PHOTO, link: '/snacks', isActive: true };
  const event = { slug: 'retirement-party', name: 'Retirement party', text: '', menus: ['festive-veg-spread'], minGuests: 50, isActive: true };
  afterEach(() => t.prisma.businessSetting.deleteMany({ where: { key: { in: ['website.offers', 'catering.events', 'website.showTodaysMenu'] } } }));

  it('reach visitors once the owner has saved them', async () => {
    expect(await shown()).toMatchObject({ 'website.offers': [], 'catering.events': [], 'website.showTodaysMenu': true });
    await patch({ 'website.offers': [offer], 'catering.events': [event], 'website.showTodaysMenu': false }).expect(200);
    expect(await shown()).toMatchObject({ 'website.offers': [offer], 'catering.events': [event], 'website.showTodaysMenu': false });
  });

  it('are refused when they make no sense', async () => {
    await patch({ 'website.offers': [{ ...offer, title: ' ' }] }).expect(400);
    await patch({ 'website.offers': [{ ...offer, link: 'https://example.com' }] }).expect(400);
    await patch({ 'website.offers': [{ ...offer, imageUrl: 'https://example.com/a.jpg' }] }).expect(400);
    await patch({ 'website.offers': [offer, offer] }).expect(400);
    await patch({ 'catering.events': [event, event] }).expect(400);
    await patch({ 'catering.events': [{ ...event, slug: '../x' }] }).expect(400);
    await patch({ 'catering.events': [{ ...event, minGuests: 0 }] }).expect(400);
  });
});

describe('the photo of a customer', () => {
  type Signed = { url: string; fields: Record<string, string> };
  const address = (signed: Signed, version = 1) => `https://res.cloudinary.com/our-cloud/image/upload/v${version}/${signed.fields.public_id}.jpg`;
  const photo = `${V1}/account/photo`;
  afterEach(() => vi.unstubAllGlobals());

  it('is theirs alone: signed for one place, saved, shown and removed', async () => {
    const signed = (await customer.post(`${photo}/upload`).expect(200)).body as Signed;
    expect(JSON.stringify(signed)).not.toContain('cloud-secret');
    expect(signed.fields.public_id).toMatch(/^zodokarte\/customers\/[0-9a-f]{32}$/);
    expect((await customer.put(photo).send({ url: address(signed) }).expect(200)).body).toMatchObject({ photoUrl: address(signed), canAddPhoto: true });
    expect((await customer.get(`${V1}/account/profile`)).body).toMatchObject({ photoUrl: address(signed) });

    const other = await t.signInCustomer('90000 00061');
    expect((await other.get(`${V1}/account/profile`)).body).toMatchObject({ photoUrl: null });
    for (const url of [address(signed), PHOTO, `${address(signed)}?x=1`, 'javascript:alert(1)']) expect(code(await other.put(photo).send({ url }).expect(400))).toBe('NOT_YOUR_PHOTO');

    const sent = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}')));
    vi.stubGlobal('fetch', sent);
    expect((await customer.delete(photo).expect(200)).body).toMatchObject({ photoUrl: null });
    expect(sent.mock.calls[0]?.[0]).toBe('https://api.cloudinary.com/v1_1/our-cloud/image/destroy');
    expect((sent.mock.calls[0]?.[1]?.body as URLSearchParams).toString()).toContain(encodeURIComponent(signed.fields.public_id!));
    await staff.post(`${photo}/upload`).expect(403);
  });
});

describe('what customers said', () => {
  it('is added, shown, hidden and removed by the owner', async () => {
    const review = { authorName: 'Test customer', rating: null, body: 'Test words', isShown: true };
    const shown = async () => ((await t.agent().get(`${V1}/reviews/featured`).expect(200)).body as { authorName: string }[]).filter((r) => r.authorName === 'Test customer').length;
    const [added] = (await owner.post(`${V1}/admin/reviews`).send(review).expect(201)).body as { id: string }[];
    expect(await shown()).toBe(1);
    await owner.put(`${V1}/admin/reviews/${added!.id}`).send({ ...review, isShown: false }).expect(200);
    expect(await shown()).toBe(0);
    await owner.post(`${V1}/admin/reviews`).send({ ...review, rating: 6 }).expect(400);
    await staff.get(`${V1}/admin/reviews`).expect(403);
    await owner.delete(`${V1}/admin/reviews/${added!.id}`).expect(200);
    await owner.delete(`${V1}/admin/reviews/${added!.id}`).expect(404);
  });

  it('is written by customers, once for each delivered order, and only hidden by the owner', async () => {
    const customer = await t.signInCustomer('90000 00071');
    const other = await t.signInCustomer('90000 00072');
    const { id: customerId } = await t.prisma.user.findUniqueOrThrow({ where: { phone: '+919000000071' } });
    const order = { customerId, contactName: 'Test', contactPhone: '+919000000071', addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500001', subtotal: 100, totalAmount: 100, policySnapshot: {} };
    const numbers = ['299999991', '299999992'];
    await t.prisma.snackOrder.createMany({ data: [{ ...order, orderNumber: numbers[0]!, idempotencyKey: 'review-1', status: 'DELIVERED' }, { ...order, orderNumber: numbers[1]!, idempotencyKey: 'review-2' }] });
    const review = { number: numbers[0], authorName: 'Test customer', rating: 4, body: 'Test words' };
    const open = async () => ((await customer.get(`${V1}/account/reviews/open`).expect(200)).body as { number: string }[]).map(({ number }) => number);
    const shown = async (path = '') => (await t.agent().get(`${V1}/reviews${path}`).expect(200)).body as { id: string; body: string }[];

    expect(await open()).toEqual([numbers[0]]);
    await t.agent().post(`${V1}/account/reviews`).send(review).expect(401);
    await other.post(`${V1}/account/reviews`).send(review).expect(404);
    await customer.post(`${V1}/account/reviews`).send({ ...review, number: numbers[1] }).expect(404);
    await customer.post(`${V1}/account/reviews`).send({ ...review, rating: 0 }).expect(400);
    await customer.post(`${V1}/account/reviews`).send({ ...review, body: ' ' }).expect(400);
    const answers = await Promise.all([customer.post(`${V1}/account/reviews`).send(review), customer.post(`${V1}/account/reviews`).send(review)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await open()).toEqual([]);
    const [written] = await shown();
    expect(written).toEqual({ id: expect.any(String) as string, authorName: 'Test customer', rating: 4, body: 'Test words' });
    expect(await shown('/featured')).toEqual([written]);

    // The owner cannot put other words in the customer's mouth.
    const url = `${V1}/admin/reviews/${written!.id}`;
    const saved = (await owner.put(url).send({ authorName: 'X', rating: 5, body: 'Changed', isShown: false }).expect(200)).body as unknown[];
    expect(saved).toEqual([{ id: written!.id, authorName: 'Test customer', rating: 4, body: 'Test words', isShown: false, orderNumber: numbers[0] }]);
    expect(await shown()).toEqual([]);
    await owner.delete(url).expect(200);
    await t.prisma.snackOrder.deleteMany({ where: { orderNumber: { in: numbers } } });
  });

  it('is shown in full on the page of all reviews, and the newest six on the home page', async () => {
    await t.prisma.review.createMany({ data: Array.from({ length: 8 }, (_, i) => ({ authorName: 'Many', body: `Words ${i}`, isOwnerProvided: true, status: 'APPROVED' as const, isFeatured: true })) });
    expect((await t.agent().get(`${V1}/reviews`).expect(200)).body).toHaveLength(8);
    expect((await t.agent().get(`${V1}/reviews/featured`).expect(200)).body).toHaveLength(6);
    await t.prisma.review.deleteMany({ where: { authorName: 'Many' } });
  });
});
