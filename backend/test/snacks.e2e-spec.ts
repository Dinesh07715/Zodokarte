import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, demoProducts, DEMO_STOCK, loadDemoData } from '../prisma/demo-data.js';
import type { AdminDeliveryResponse } from '../src/admin/admin-delivery.controller.js';
import type { AdminProductResponse } from '../src/admin/products.dto.js';
import { OtpSender } from '../src/auth/otp-sender.js';
import { PhoneAccountsService } from '../src/auth/phone-accounts.service.js';
import type { CartResponse } from '../src/cart/cart.dto.js';
import type { OrderResponse } from '../src/orders/orders.dto.js';
import type { ProductResponse, ProductSummaryResponse } from '../src/snacks/snacks.responses.js';
import { startApp, type Agent } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
/** Pack ids. */
let pack: { fresh: string; dry: string; dryBig: string; vacuum: string; soldOut: string };

const PHONE = '+919000000011';
const V1 = '/api/v1';

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  const packId = async (sku: string) => (await t.prisma.productVariant.findUniqueOrThrow({ where: { sku } })).id;
  pack = {
    fresh: await packId('sample-fresh-snack-250 g'),
    dry: await packId('sample-dry-mixture-250 g'),
    dryBig: await packId('sample-dry-mixture-500 g'),
    vacuum: await packId('sample-vacuum-snack-400 g'),
    soldOut: await packId('sample-sold-out-snack-250 g'),
  };
  customer = await t.signInCustomer(PHONE);
});
afterAll(async () => {
  await t.reset();
  await t.app.close();
});

const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;
const cartOf = async (agent: Agent) => (await agent.get(`${V1}/cart`).expect(200)).body as CartResponse;
const add = async (agent: Agent, variantId: string, quantity = 1, status = 200) => (await agent.post(`${V1}/cart/items`).send({ variantId, quantity }).expect(status)).body as CartResponse;
const sendTo = async (agent: Agent, pincode: string) => (await agent.put(`${V1}/cart/pincode`).send({ pincode }).expect(200)).body as CartResponse;
const stock = (variantId: string) => t.prisma.inventory.findUniqueOrThrow({ where: { variantId }, select: { quantity: true, reserved: true } });
const setting = (key: string, value: boolean | string) => t.prisma.businessSetting.update({ where: { key }, data: { value } });

const orderRequest = (expectedTotal: string, pincode: string = demoPincodes.local, more: object = {}) => ({
  idempotencyKey: randomUUID(),
  contact: { name: 'Test Customer', phone: '9000000011', email: '' },
  address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode },
  expectedTotal,
  acceptedPolicy: true,
  ...more,
});
/** Puts packs in the cart and orders them at the price the cart shows. */
async function order(agent: Agent, variantId = pack.dry, quantity = 2, pincode = demoPincodes.local): Promise<OrderResponse> {
  await add(agent, variantId, quantity);
  const { total } = await sendTo(agent, pincode);
  return (await agent.post(`${V1}/orders`).send(orderRequest(total, pincode)).expect(201)).body as OrderResponse;
}

describe('a customer without a mobile number', () => {
  it('proves one before the order, wherever a code can be sent', async () => {
    const { id } = await t.prisma.user.findUniqueOrThrow({ where: { phone: PHONE } });
    await t.prisma.user.update({ where: { id }, data: { phone: null, phoneVerifiedAt: null, googleSubject: 'google-1', googleEmail: 'test@example.com' } });
    await add(customer, pack.dry, 2);
    const { total } = await sendTo(customer, demoPincodes.local);
    const body = orderRequest(total);
    expect(codeOf((await customer.post(`${V1}/orders`).send(body).expect(409)).body)).toBe('PHONE_NEEDED');
    expect(await t.prisma.snackOrder.count()).toBe(0);

    const phones = t.app.get(PhoneAccountsService);
    const ways = vi.spyOn(t.app.get(OtpSender), 'ways').mockResolvedValueOnce({ sms: false, whatsapp: false });
    await expect(phones.assertProven(id)).resolves.toBeUndefined(); // Nobody could prove one, so the typed number has to do.
    ways.mockRestore();
    await expect(phones.assertProven(id)).rejects.toMatchObject({ status: 409 });

    await t.prisma.user.update({ where: { id }, data: { phone: PHONE, phoneVerifiedAt: new Date() } });
    await customer.post(`${V1}/orders`).send(body).expect(201);
    await t.prisma.user.update({ where: { id }, data: { phone: null, phoneVerifiedAt: null } });
    await customer.post(`${V1}/orders`).send(body).expect(201); // A repeat gets the same answer.
    expect(await t.prisma.snackOrder.count()).toBe(1);
  });
});

describe('catalogue', () => {
  const slugs = async (query = '') => ((await t.agent().get(`${V1}/snacks/products${query}`).expect(200)).body as ProductSummaryResponse[]).map((p) => p.slug.replace('sample-', ''));

  it('searches, filters and sorts', async () => {
    expect((await slugs()).toSorted()).toEqual(['dry-mixture', 'fresh-snack', 'sold-out-snack', 'vacuum-snack']);
    expect(await slugs('?search=MIXTURE%20sample')).toEqual(['dry-mixture']);
    expect(await slugs('?search=ingredients')).toEqual(['dry-mixture']);
    expect(await slugs('?search=%25')).toEqual([]);
    expect(await slugs('?packaging=FRESH,VACUUM_SEALED&sort=name')).toEqual(['fresh-snack', 'vacuum-snack']);
    expect(await slugs('?sort=price-low&inStock=true')).toEqual(['fresh-snack', 'dry-mixture', 'vacuum-snack']);
    expect(await slugs('?sort=price-high')).toEqual(['vacuum-snack', 'dry-mixture', 'sold-out-snack', 'fresh-snack']);
    await t.agent().get(`${V1}/snacks/products?sort=cheap`).expect(400);
    await t.agent().get(`${V1}/snacks/products?packaging=PAPER`).expect(400);
  });

  it('shows one product with its packs, but no stock numbers', async () => {
    const res = await t.agent().get(`${V1}/snacks/products/sample-dry-mixture`).expect(200);
    const product = res.body as ProductResponse;
    expect(product).toMatchObject({ ingredients: 'Sample ingredients', packaging: ['TRAVEL_SAFE'], images: [] });
    expect(product.variants).toEqual([
      { id: pack.dry, label: '250 g', price: '110.00', inStock: true },
      { id: pack.dryBig, label: '500 g', price: '200.00', inStock: true },
    ]);
    expect(res.text).not.toContain(String(DEMO_STOCK));
    await t.agent().get(`${V1}/snacks/products/placeholder-snack-1`).expect(404);
  });

  it('hides a category together with its products', async () => {
    const [category] = (await t.agent().get(`${V1}/snacks/categories`).expect(200)).body as { slug: string }[];
    expect(await slugs(`?category=${category!.slug}`)).toHaveLength(4);
    expect(await slugs('?category=other')).toEqual([]);
    await t.prisma.productCategory.update({ where: { slug: category!.slug }, data: { isActive: false } });
    try {
      expect(await slugs()).toEqual([]);
      expect((await t.agent().get(`${V1}/snacks/categories`)).body).not.toContainEqual(expect.objectContaining({ slug: category!.slug }));
      await t.agent().get(`${V1}/snacks/products/sample-dry-mixture`).expect(404);
    } finally {
      await t.prisma.productCategory.update({ where: { slug: category!.slug }, data: { isActive: true } });
    }
  });
});

describe('cart', () => {
  it('belongs to one browser, starts empty and keeps what is added', async () => {
    const guest = t.agent();
    expect(await cartOf(guest)).toMatchObject({ isOpen: true, items: [], itemCount: 0, canCheckout: false });
    expect(await t.prisma.cart.count()).toBe(0);
    await add(guest, pack.dry, 2);
    const cart = await add(guest, pack.dry, 1);
    expect(cart).toMatchObject({ itemCount: 3, subtotal: '330.00', total: '330.00', delivery: null, canCheckout: false });
    expect(cart.items).toMatchObject([{ name: 'Sample dry mixture', pack: '250 g', unitPrice: '110.00', lineTotal: '330.00', problem: null }]);
    expect((await cartOf(t.agent())).items).toEqual([]);

    const setTo = (quantity: number) => guest.put(`${V1}/cart/items/${pack.dry}`).send({ quantity });
    expect((await setTo(5).expect(200)).body).toMatchObject({ itemCount: 5 });
    expect((await setTo(0).expect(200)).body).toMatchObject({ itemCount: 0 });
    await setTo(-1).expect(400);
    await setTo(1.5).expect(400);
  });

  it('keeps its key in an HTTP-only cookie and only a hash of it in the database', async () => {
    const res = await t.agent().post(`${V1}/cart/items`).send({ variantId: pack.dry, quantity: 1 }).expect(200);
    const [cookie] = res.get('Set-Cookie')!;
    expect(cookie).toMatch(/^zk_cart=.*HttpOnly; SameSite=Lax/);
    const { guestTokenHash } = await t.prisma.cart.findFirstOrThrow();
    expect(cookie).not.toContain(guestTokenHash);
  });

  it('refuses what is not on sale or not in stock', async () => {
    expect(codeOf(await add(t.agent(), pack.soldOut, 1, 409))).toBe('NOT_ENOUGH_STOCK');
    await t.prisma.product.update({ where: { slug: 'sample-dry-mixture' }, data: { status: 'DRAFT' } });
    expect(codeOf(await add(t.agent(), pack.dry, 1, 404))).toBe('PRODUCT_NOT_FOUND');
    await add(t.agent(), randomUUID(), 1, 404);
  });

  it('follows the customer when they sign in, adding to what the account had', async () => {
    await add(customer, pack.dry, 1);
    const guest = t.agent();
    await add(guest, pack.dry, 2);
    await add(guest, pack.fresh, 1);
    await sendTo(guest, demoPincodes.local);

    // Otherwise the resend limit refuses a second code for this number.
    await t.prisma.otpVerification.deleteMany();
    await guest.post(`${V1}/auth/otp/request`).send({ phone: PHONE }).expect(200);
    await guest.post(`${V1}/auth/otp/verify`).send({ phone: PHONE, code: t.codes.get(PHONE) }).expect(200);
    const carts = await Promise.all([cartOf(guest), cartOf(guest), cartOf(guest)]);
    for (const cart of carts) expect(cart).toMatchObject({ itemCount: 4, delivery: { pincode: demoPincodes.local } });
    expect(await cartOf(customer)).toMatchObject({ itemCount: 4 });
    expect(await t.prisma.cart.count()).toBe(1);
  });
});

describe('delivery by road distance', () => {
  it.each([
    ['local', 10, '60.00', [null, null, null]],
    ['regional', 150, '180.00', ['CANNOT_TRAVEL', null, null]],
    ['far', 620, '180.00', ['CANNOT_TRAVEL', 'CANNOT_TRAVEL', null]],
  ] as const)('%s: %i km', async (band, distanceKm, charge, problems) => {
    const guest = t.agent();
    for (const id of [pack.fresh, pack.dry, pack.vacuum]) await add(guest, id, 1);
    const cart = await sendTo(guest, demoPincodes[band]);
    expect(cart.delivery).toMatchObject({ status: 'READY', distanceKm, charge });
    expect(cart.items.map((i) => i.problem)).toEqual(problems);
    expect(cart.canCheckout).toBe(band === 'local');
  });

  it('is never free, however large the order, and asks for the minimum order', async () => {
    const guest = t.agent();
    await add(guest, pack.fresh, 1);
    expect(await sendTo(guest, demoPincodes.local)).toMatchObject({ total: '150.00', canCheckout: false, delivery: { minOrder: '100.00', shortBy: '10.00' } });
    expect(await add(guest, pack.fresh, 11)).toMatchObject({ subtotal: '1080.00', total: '1140.00', canCheckout: true, delivery: { charge: '60.00', freeAbove: null } });
  });

  it('never guesses an unknown distance or a charge that is not decided', async () => {
    await add(customer, pack.dry, 2);
    expect(await sendTo(customer, '110001')).toMatchObject({ canCheckout: false, total: '220.00', delivery: { status: 'DISTANCE_UNKNOWN', distanceKm: null, charge: null } });
    expect(codeOf((await customer.post(`${V1}/orders`).send(orderRequest('220.00', '110001')).expect(409)).body)).toBe('CANNOT_DELIVER');
    await t.prisma.deliveryZone.updateMany({ where: { minKm: 0 }, data: { minOrderAmount: null } });
    expect(await sendTo(customer, demoPincodes.local)).toMatchObject({ canCheckout: false, delivery: { status: 'NOT_CONFIGURED', charge: null } });
    expect(codeOf((await customer.post(`${V1}/orders`).send(orderRequest('280.00')).expect(409)).body)).toBe('CANNOT_DELIVER');
    await customer.put(`${V1}/cart/pincode`).send({ pincode: '012345' }).expect(400);
  });
});

describe('ordering', () => {
  it('goes from the cart to the door, and the stock follows', async () => {
    const placed = await order(customer, pack.dry, 2);
    expect(placed).toMatchObject({ status: 'PLACED', subtotal: '220.00', deliveryCharge: '60.00', totalAmount: '280.00', amountPaid: '0.00', distanceKm: 10, canCancel: true });
    expect(placed.orderNumber).toMatch(/^2\d{8}$/);
    expect(placed.items).toMatchObject([{ name: 'Sample dry mixture', pack: '250 g', packaging: 'TRAVEL_SAFE', quantity: 2, unitPrice: '110.00' }]);
    expect((await cartOf(customer)).items).toEqual([]);
    expect(await stock(pack.dry)).toEqual({ quantity: DEMO_STOCK, reserved: 2 });

    const staff = await t.signInStaff('ADMIN');
    const path = `${V1}/admin/orders/${placed.orderNumber}`;
    expect((await staff.get(`${V1}/admin/orders?status=PLACED&search=test%20cust`).expect(200)).body).toMatchObject({ total: 1, orders: [{ orderNumber: placed.orderNumber, contactPhone: PHONE }] });
    const move = (status: string, note?: string) => staff.patch(`${path}/status`).send({ status, note });
    expect(codeOf((await move('DELIVERED').expect(409)).body)).toBe('STATUS_NOT_ALLOWED');
    expect(codeOf((await move('PAYMENT_CONFIRMED').expect(409)).body)).toBe('STATUS_NOT_ALLOWED');
    for (const status of ['ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH']) await move(status).expect(200);
    expect(await stock(pack.dry)).toEqual({ quantity: DEMO_STOCK, reserved: 2 });
    await move('OUT_FOR_DELIVERY', 'With our rider').expect(200);
    expect(await stock(pack.dry)).toEqual({ quantity: DEMO_STOCK - 2, reserved: 0 });
    await move('CANCELLED', 'Too late').expect(409);
    expect((await move('DELIVERED').expect(200)).body).toMatchObject({ nextStatuses: [] });

    const seen = (await customer.get(`${V1}/orders/${placed.orderNumber}`).expect(200)).body as OrderResponse;
    expect(seen.timeline.map((e) => e.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(seen.timeline[4]?.note).toBe('With our rider');
    expect((await customer.get(`${V1}/orders`).expect(200)).body).toMatchObject([{ status: 'DELIVERED', itemCount: 2 }]);
  });

  it('repeats an answer instead of an order', async () => {
    await add(customer, pack.dry, 2);
    const { total } = await sendTo(customer, demoPincodes.local);
    const body = orderRequest(total);
    const answers = await Promise.all([1, 2, 3].map(() => customer.post(`${V1}/orders`).send(body).expect(201)));
    expect(new Set(answers.map((a) => (a.body as OrderResponse).orderNumber)).size).toBe(1);
    await setting('snacks.onlineOrderingEnabled', false);
    await customer.post(`${V1}/orders`).send(body).expect(201);
    expect(await t.prisma.snackOrder.count()).toBe(1);
    expect(await stock(pack.dry)).toMatchObject({ reserved: 2 });
  });

  it('sells the last pack once, however many ask together', async () => {
    await t.prisma.inventory.update({ where: { variantId: pack.vacuum }, data: { quantity: 1 } });
    const buyers = await Promise.all([1, 2, 3, 4].map((n) => t.signInCustomer(`900000002${n}`)));
    for (const buyer of buyers) {
      // In different orders, so that wrong locking would deadlock.
      const ids = buyers.indexOf(buyer) % 2 ? [pack.vacuum, pack.dry] : [pack.dry, pack.vacuum];
      for (const id of ids) await add(buyer, id, 1);
      await sendTo(buyer, demoPincodes.local);
    }
    const results = await Promise.all(buyers.map((buyer) => buyer.post(`${V1}/orders`).send(orderRequest('350.50'))));
    expect(results.map((r) => r.status).toSorted()).toEqual([201, 409, 409, 409]);
    for (const r of results.filter((x) => x.status === 409)) expect(codeOf(r.body)).toMatch(/^ITEM_/);
    expect(await stock(pack.vacuum)).toEqual({ quantity: 1, reserved: 1 });
    expect(await stock(pack.dry)).toMatchObject({ reserved: 1 });
  });

  it('checks price, destination, policy and stock again, and changes nothing when it refuses', async () => {
    const refuse = async (body: object, code: string) => expect(codeOf((await customer.post(`${V1}/orders`).send(body).expect(409)).body)).toBe(code);
    await refuse(orderRequest('0.00'), 'CART_EMPTY');
    await add(customer, pack.dry, 2);
    await sendTo(customer, demoPincodes.regional);
    await refuse(orderRequest('280.00'), 'PINCODE_CHANGED');
    await sendTo(customer, demoPincodes.local);
    await refuse(orderRequest('1.00'), 'PRICE_CHANGED');
    await customer.post(`${V1}/orders`).send(orderRequest('280.00', demoPincodes.local, { acceptedPolicy: false })).expect(400);
    await customer.post(`${V1}/orders`).send({ ...orderRequest('280.00'), subtotal: '1.00' }).expect(400);
    await sendTo(customer, demoPincodes.far);
    await refuse(orderRequest('400.00', demoPincodes.far), 'ITEM_CANNOT_TRAVEL');
    await sendTo(customer, demoPincodes.local);
    await t.prisma.inventory.update({ where: { variantId: pack.dry }, data: { quantity: 1 } });
    await refuse(orderRequest('280.00'), 'ITEM_NOT_ENOUGH_STOCK');
    expect(await stock(pack.dry)).toEqual({ quantity: 1, reserved: 0 });
    expect(await t.prisma.snackOrder.count()).toBe(0);
    expect(await cartOf(customer)).toMatchObject({ itemCount: 2 });
  });

  it('lets the customer cancel until we accept, and puts the packs back once', async () => {
    const first = await order(customer);
    const cancel = (o: OrderResponse) => customer.post(`${V1}/orders/${o.orderNumber}/cancel`);
    const both = await Promise.all([cancel(first), cancel(first)]);
    expect(both.map((r) => r.status).toSorted()).toEqual([200, 409]);
    expect(await stock(pack.dry)).toEqual({ quantity: DEMO_STOCK, reserved: 0 });

    const second = await order(customer);
    const staff = await t.signInStaff('ADMIN');
    const path = `${V1}/admin/orders/${second.orderNumber}/status`;
    await staff.patch(path).send({ status: 'ACCEPTED' }).expect(200);
    expect(codeOf((await cancel(second).expect(409)).body)).toBe('CANNOT_CANCEL');
    expect(codeOf((await staff.patch(path).send({ status: 'CANCELLED' }).expect(400)).body)).toBe('REASON_REQUIRED');
    await staff.patch(path).send({ status: 'CANCELLED', note: 'Oil ran out' }).expect(200);
    expect((await customer.get(`${V1}/orders/${second.orderNumber}`)).body).toMatchObject({ cancellationReason: 'Oil ran out', canCancel: false });
    expect(await stock(pack.dry)).toEqual({ quantity: DEMO_STOCK, reserved: 0 });
  });

  it('allows three waiting orders at a time', async () => {
    for (let i = 0; i < 3; i++) await order(customer);
    await add(customer, pack.dry, 2);
    await sendTo(customer, demoPincodes.local);
    expect(codeOf((await customer.post(`${V1}/orders`).send(orderRequest('280.00')).expect(409)).body)).toBe('TOO_MANY_WAITING');
  });

  it('keeps orders private', async () => {
    const { orderNumber } = await order(customer);
    const other = await t.signInCustomer('9000000012');
    await other.get(`${V1}/orders/${orderNumber}`).expect(404);
    await other.post(`${V1}/orders/${orderNumber}/cancel`).expect(404);
    expect((await other.get(`${V1}/orders`)).body).toEqual([]);
    for (const path of ['orders', `orders/${orderNumber}`, 'admin/orders', 'admin/products', 'admin/delivery']) await t.agent().get(`${V1}/${path}`).expect(401);
    for (const path of ['admin/orders', 'admin/products', 'admin/product-categories', 'admin/delivery']) await customer.get(`${V1}/${path}`).expect(403);
  });

  it('keeps the terms and names an order was made under', async () => {
    const { orderNumber, cancellationPolicy } = await order(customer);
    await setting('snacks.cancellationPolicy', 'New terms');
    await t.prisma.product.update({ where: { slug: 'sample-dry-mixture' }, data: { name: 'Renamed' } });
    await t.prisma.productVariant.update({ where: { id: pack.dry }, data: { price: '999' } });
    expect((await customer.get(`${V1}/orders/${orderNumber}`)).body).toMatchObject({ cancellationPolicy, totalAmount: '280.00', items: [{ name: 'Sample dry mixture' }] });
  });
});

describe('opening and closing', () => {
  it('names everything that is missing and refuses to open without it', async () => {
    const admin = await t.signInStaff('ADMIN');
    const status = async () => (await admin.get(`${V1}/admin/settings`).expect(200)).body as { isOrderingOpen: boolean; missingForOrdering: string[] };
    const open = () => admin.patch(`${V1}/admin/settings`).send({ values: { 'snacks.onlineOrderingEnabled': true } });
    expect(await status()).toMatchObject({ isOrderingOpen: true, missingForOrdering: [] });

    await t.prisma.product.updateMany({ where: { status: 'ACTIVE' }, data: { status: 'DRAFT' } });
    await t.prisma.deliveryPincode.deleteMany();
    await t.prisma.businessSetting.deleteMany({ where: { key: 'snacks.delivery' } });
    await t.prisma.businessSetting.update({ where: { key: 'snacks.onlineOrderingEnabled' }, data: { value: false } });
    await admin.patch(`${V1}/admin/settings`).send({ values: { 'snacks.cancellationPolicy': null } }).expect(200);
    const sender = vi.spyOn(t.app.get(OtpSender), 'ways').mockResolvedValue({ sms: false, whatsapp: false });
    expect(await status()).toEqual(expect.objectContaining({ isOrderingOpen: false, missingForOrdering: ['snacks.cancellationPolicy', 'publishedProduct', 'deliveryCharges', 'roadDistances', 'customerSignIn'] }));
    await open().expect(400);
    sender.mockRestore();
    // Changing a booking setting is not held up by what snacks still need.
    await admin.patch(`${V1}/admin/settings`).send({ values: { 'catering.minGuests': 10 } }).expect(200);
  });

  it('takes no orders while closed, but keeps the catalogue and the cart', async () => {
    await add(customer, pack.dry, 2);
    await sendTo(customer, demoPincodes.local);
    await setting('snacks.onlineOrderingEnabled', false);
    expect(await cartOf(customer)).toMatchObject({ isOpen: false, itemCount: 2, canCheckout: false });
    expect(codeOf(await add(customer, pack.dry, 1, 409))).toBe('ORDERING_CLOSED');
    expect(codeOf((await customer.post(`${V1}/orders`).send(orderRequest('280.00')).expect(409)).body)).toBe('ORDERING_CLOSED');
    expect((await customer.put(`${V1}/cart/items/${pack.dry}`).send({ quantity: 0 }).expect(200)).body).toMatchObject({ itemCount: 0 });
    expect((await t.agent().get(`${V1}/snacks/products`)).body).toHaveLength(demoProducts.length);
  });
});

describe('admin', () => {
  const newProduct = { name: 'Sample test product', description: '', categoryId: null, packaging: [] as string[], isFeatured: false, sortOrder: 5 };

  it('takes a product from draft to sale', async () => {
    const admin = await t.signInStaff('ADMIN');
    const created = (await admin.post(`${V1}/admin/products`).send(newProduct).expect(201)).body as AdminProductResponse;
    expect(created).toMatchObject({ slug: 'sample-test-product', status: 'DRAFT', missing: ['PACKAGING', 'PACK'] });
    const path = `${V1}/admin/products/${created.id}`;
    const publish = () => admin.patch(`${path}/status`).send({ status: 'ACTIVE' });
    expect(codeOf((await publish().expect(422)).body)).toBe('NOT_SELLABLE');
    await admin.put(path).send({ ...newProduct, packaging: ['TRAVEL_SAFE'] }).expect(200);
    await admin.post(`${path}/variants`).send({ label: '250 g', price: '0', isActive: true }).expect(400);
    const withPack = (await admin.post(`${path}/variants`).send({ label: '250 g', price: '75.5', isActive: true }).expect(201)).body as AdminProductResponse;
    await admin.post(`${path}/variants`).send({ label: '250 g', price: '80', isActive: true }).expect(409);
    await publish().expect(200);
    const variantId = withPack.variants[0]!.id;
    const change = (n: number) => admin.post(`${path}/variants/${variantId}/stock`).send({ change: n });
    await change(5).expect(200);
    expect((await change(-2).expect(200)).body).toMatchObject({ variants: [{ quantity: 3, reserved: 0, price: '75.50' }] });
    expect(codeOf((await change(-4).expect(409)).body)).toBe('STOCK_PROMISED');
    await admin.post(`${path}/images`).send({ url: 'https://evil.example/x.jpg', alt: 'x' }).expect(400);
    const withImage = (await admin.post(`${path}/images`).send({ url: 'https://res.cloudinary.com/demo/x.jpg', alt: 'A photo' }).expect(201)).body as AdminProductResponse;
    expect((await t.agent().get(`${V1}/snacks/products/sample-test-product`).expect(200)).body).toMatchObject({ fromPrice: '75.50', inStock: true, image: { alt: 'A photo' } });
    const second = 'https://res.cloudinary.com/demo/y.jpg';
    const { id: replaces } = withImage.images[0]!;
    expect((await admin.post(`${path}/images`).send({ url: second, alt: 'Another photo', replaces }).expect(201)).body).toMatchObject({ images: [{ id: replaces, url: second, alt: 'Another photo' }] });
    await admin.delete(`${path}/images/${withImage.images[0]!.id}`).expect(200);

    // While it is on sale it must stay sellable, and its address must not move.
    await admin.put(`${path}/variants/${variantId}`).send({ label: '250 g', price: '75.5', isActive: false }).expect(422);
    expect((await admin.put(path).send({ ...newProduct, name: 'New name', packaging: ['TRAVEL_SAFE'] }).expect(200)).body).toMatchObject({ slug: 'sample-test-product' });
    const actions = (await t.prisma.auditLog.findMany({ where: { entityId: created.id } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['product.added', 'product.pack_added', 'product.status_changed', 'product.stock_changed', 'product.image_removed']));
  });

  it("does not let one product's address change another's packs", async () => {
    const admin = await t.signInStaff('ADMIN');
    const { id } = await t.prisma.product.findUniqueOrThrow({ where: { slug: 'sample-fresh-snack' } });
    await admin.put(`${V1}/admin/products/${id}/variants/${pack.dry}`).send({ label: 'x', price: '1', isActive: true }).expect(404);
    await admin.post(`${V1}/admin/products/${id}/variants/${pack.dry}/stock`).send({ change: 1 }).expect(404);
  });

  it('manages categories', async () => {
    const admin = await t.signInStaff('ADMIN');
    const list = (await admin.post(`${V1}/admin/product-categories`).send({ name: 'Sample category', isActive: true, sortOrder: 99 }).expect(201)).body as { id: string; name: string }[];
    const { id } = list.find((c) => c.name === 'Sample category')!;
    try {
      const saved = (await admin.put(`${V1}/admin/product-categories/${id}`).send({ name: 'Sample category 2', isActive: false, sortOrder: 98 }).expect(200)).body as object[];
      expect(saved).toContainEqual({ id, name: 'Sample category 2', isActive: false, sortOrder: 98, photo: null, productCount: 0 });
      // It is on the website at once, without a product or a photo.
      const photo = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
      const shown = async () => ((await t.agent().get(`${V1}/snacks/categories`).expect(200)).body as { name: string }[]).map(({ name }) => name);
      const save = (body: object) => admin.put(`${V1}/admin/product-categories/${id}`).send({ name: 'Sample category 2', isActive: true, sortOrder: 98, ...body });
      expect(await shown()).not.toContain('Sample category 2');
      await save({}).expect(200);
      expect(await shown()).toContain('Sample category 2');
      await save({ photo: 'https://example.com/a.jpg' }).expect(400);
      expect((await save({ photo }).expect(200)).body).toContainEqual(expect.objectContaining({ id, photo }));
      expect((await save({}).expect(200)).body).toContainEqual(expect.objectContaining({ id, photo }));
      await save({ isActive: false }).expect(200);
      expect(await shown()).not.toContain('Sample category 2');
      expect((await save({ photo: null }).expect(200)).body).toContainEqual(expect.objectContaining({ id, photo: null }));
      await admin.post(`${V1}/admin/product-categories`).send({ name: 'మిక్చర్', isActive: true, sortOrder: 1 }).expect(422);
    } finally {
      await t.prisma.productCategory.delete({ where: { id } });
    }
  });

  it('sets distances and minimum orders without gaps between zones', async () => {
    const admin = await t.signInStaff('ADMIN');
    const { zones } = (await admin.get(`${V1}/admin/delivery`).expect(200)).body as AdminDeliveryResponse;
    const body = zones.map(({ id, name, maxKm, allowedPackaging, minOrderAmount, isActive }) => ({ id, name, maxKm, allowedPackaging, minOrderAmount, isActive }));
    const save = (list: object[]) => admin.put(`${V1}/admin/delivery/zones`).send({ zones: list });
    try {
      const saved = (await save([{ ...body[0], maxKm: 25, minOrderAmount: '250' }, body[1]!, { ...body[2], minOrderAmount: null }]).expect(200)).body as AdminDeliveryResponse;
      expect(saved.zones.map((z) => [z.minKm, z.maxKm, z.isPending])).toEqual([[0, 25, false], [25, 200, false], [200, null, true]]);
      await add(customer, pack.dry, 2);
      expect((await sendTo(customer, demoPincodes.local)).delivery).toMatchObject({ charge: '60.00', minOrder: '250.00', shortBy: '30.00' });
      await save([body[0]!, { ...body[1], maxKm: 20 }, body[2]!]).expect(400);
      await save([{ ...body[0], maxKm: null }, body[1]!, body[2]!]).expect(400);
      await save([body[0]!, body[1]!]).expect(400);
      await save([{ ...body[0], minOrderAmount: '-5' }, body[1]!, body[2]!]).expect(400);
      // A page opened before the charges moved must not seem to save them.
      await save([{ ...body[0], baseCharge: '55' }, body[1]!, body[2]!]).expect(400);
    } finally {
      await save(body).expect(200);
    }
  });

  it('takes road distances by PIN code', async () => {
    const admin = await t.signInStaff('ADMIN');
    await admin.put(`${V1}/admin/delivery/pincodes/500099`).send({ distanceKm: 30.01 }).expect(200);
    await add(customer, pack.fresh, 2);
    expect((await sendTo(customer, '500099')).items[0]?.problem).toBe('CANNOT_TRAVEL');
    await admin.put(`${V1}/admin/delivery/pincodes/500099`).send({ distanceKm: 30 }).expect(200);
    expect((await cartOf(customer)).items[0]?.problem).toBeNull();
    await admin.put(`${V1}/admin/delivery/pincodes/99`).send({ distanceKm: 30 }).expect(400);
    await admin.delete(`${V1}/admin/delivery/pincodes/500099`).expect(200);
    expect((await cartOf(customer)).delivery?.status).toBe('DISTANCE_UNKNOWN');
  });

  it('lets staff see products but not change stock, prices or charges', async () => {
    const staff = await t.signInStaff('STAFF');
    const products = (await staff.get(`${V1}/admin/products`).expect(200)).body as AdminProductResponse[];
    const { id } = products.find((p) => p.slug === 'sample-dry-mixture')!;
    await staff.post(`${V1}/admin/products/${id}/variants/${pack.dry}/stock`).send({ change: 1 }).expect(403);
    await staff.put(`${V1}/admin/products/${id}/variants/${pack.dry}`).send({ label: 'x', price: '1', isActive: true }).expect(403);
    await staff.post(`${V1}/admin/products`).send(newProduct).expect(403);
    await staff.get(`${V1}/admin/delivery`).expect(403);
    for (const category of ['catering', 'snacks']) await staff.put(`${V1}/admin/delivery/${category}`).send({ minCharge: '1', maxCharge: '1', perKmCharge: '0' }).expect(403);
    await staff.post(`${V1}/admin/product-categories`).send({}).expect(403);
  });
});
