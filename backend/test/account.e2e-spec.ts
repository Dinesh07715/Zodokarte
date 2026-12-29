import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import type { AddressResponse } from '../src/account/account.dto.js';
import type { CartResponse, ReorderResponse } from '../src/cart/cart.dto.js';
import type { OrderResponse } from '../src/orders/orders.dto.js';
import { startApp, type Agent } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let other: Agent;

const PHONE = '+919000000031';
const V1 = '/api/v1';
const ADDRESSES = `${V1}/account/addresses`;

const clear = async () => {
  await t.prisma.payment.deleteMany();
  await t.reset();
};
beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await clear();
  customer = await t.signInCustomer(PHONE);
  other = await t.signInCustomer('9000000032');
});
afterAll(async () => {
  await clear();
  await t.app.close();
});

const home = { label: 'Home', name: 'Test Customer', phone: '90000 00031', addressLine: '1 Test Street', landmark: '', city: 'Hyderabad', pincode: '500050' };
const save = async (body: object = home, status = 201) => (await customer.post(ADDRESSES).send(body).expect(status)).body as AddressResponse[];
const list = async (agent = customer) => (await agent.get(ADDRESSES).expect(200)).body as AddressResponse[];

describe('profile', () => {
  it('can be edited, except for the proven phone number', async () => {
    expect((await customer.get(`${V1}/account/profile`).expect(200)).body).toEqual({ phone: PHONE, googleEmail: null, name: null, email: null, photoUrl: null, canAddPhoto: false });
    const put = (body: object) => customer.put(`${V1}/account/profile`).send(body);
    expect((await put({ name: ' Asha ', email: 'asha@example.com' }).expect(200)).body).toEqual({ phone: PHONE, googleEmail: null, name: 'Asha', email: 'asha@example.com', photoUrl: null, canAddPhoto: false });
    expect((await customer.get(`${V1}/auth/session`)).body).toMatchObject({ user: { name: 'Asha', email: 'asha@example.com' } });
    expect((await put({ name: 'Asha', email: '' }).expect(200)).body).toMatchObject({ email: null });
    await put({ name: ' ' }).expect(400);
    await put({ name: 'Asha', email: 'nope' }).expect(400);
    await put({ name: 'Asha', phone: '9000000099' }).expect(400);
    expect((await other.get(`${V1}/account/profile`)).body).toMatchObject({ name: null });
  });
});

describe('addresses', () => {
  it('keeps exactly one default through adding, choosing and removing', async () => {
    expect(await save()).toMatchObject([{ label: 'Home', phone: PHONE, isDefault: true }]);
    await save({ ...home, label: 'Office', addressLine: '2 Test Street' });
    const third = (await save({ ...home, label: 'Parents', addressLine: '3 Test Street' })).at(-1)!;
    const chosen = (await customer.put(`${ADDRESSES}/${third.id}/default`).expect(200)).body as AddressResponse[];
    expect(chosen.map((a) => [a.label, a.isDefault])).toEqual([['Parents', true], ['Home', false], ['Office', false]]);
    const left = (await customer.delete(`${ADDRESSES}/${third.id}`).expect(200)).body as AddressResponse[];
    expect(left.map((a) => [a.label, a.isDefault])).toEqual([['Office', true], ['Home', false]]);
    await customer.delete(`${ADDRESSES}/${third.id}`).expect(404);
  });

  it('edits an address, checks it and does not save the same one twice', async () => {
    const [{ id }] = (await save()) as [AddressResponse];
    expect(await save()).toHaveLength(1);
    expect((await customer.put(`${ADDRESSES}/${id}`).send({ ...home, label: '', landmark: 'Temple' }).expect(200)).body).toMatchObject([{ id, landmark: 'Temple', isDefault: true }]);
    expect((await list())[0]).not.toHaveProperty('label');
    for (const bad of [{ pincode: '012345' }, { phone: '123' }, { addressLine: ' ' }, { userId: randomUUID() }]) await save({ ...home, ...bad }, 400);
  });

  it('stops at ten, even when they arrive together', async () => {
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => customer.post(ADDRESSES).send({ ...home, addressLine: `${i} Test Street` })));
    expect(answers.filter((r) => r.status === 409)).toHaveLength(2);
    const saved = await list();
    expect(saved).toHaveLength(10);
    expect(saved.filter((a) => a.isDefault)).toHaveLength(1);
  });

  it("never shows or changes another customer's", async () => {
    const [{ id }] = (await save()) as [AddressResponse];
    expect(await list(other)).toEqual([]);
    await other.put(`${ADDRESSES}/${id}`).send(home).expect(404);
    await other.put(`${ADDRESSES}/${id}/default`).expect(404);
    await other.delete(`${ADDRESSES}/${id}`).expect(404);
    expect(await list()).toHaveLength(1);
  });
});

it('is only for customers', async () => {
  const staff = await t.signInStaff('ADMIN');
  for (const path of ['profile', 'addresses', 'payments']) {
    await t.agent().get(`${V1}/account/${path}`).expect(401);
    await staff.get(`${V1}/account/${path}`).expect(403);
  }
});

describe('with an earlier order', () => {
  let order: OrderResponse;
  let packs: { dry: string; fresh: string };
  const reorder = (agent: Agent) => agent.post(`${V1}/cart/reorder`).send({ orderNumber: order.orderNumber });

  beforeEach(async () => {
    await loadDemoData(t.prisma);
    const packId = async (sku: string) => (await t.prisma.productVariant.findUniqueOrThrow({ where: { sku } })).id;
    packs = { dry: await packId('sample-dry-mixture-250 g'), fresh: await packId('sample-fresh-snack-250 g') };
    await customer.post(`${V1}/cart/items`).send({ variantId: packs.dry, quantity: 2 }).expect(200);
    await customer.post(`${V1}/cart/items`).send({ variantId: packs.fresh, quantity: 1 }).expect(200);
    const { total } = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local }).expect(200)).body as CartResponse;
    const body = { idempotencyKey: randomUUID(), contact: { name: 'Test Customer', phone: PHONE }, address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: demoPincodes.local }, expectedTotal: total, acceptedPolicy: true };
    order = (await customer.post(`${V1}/orders`).send(body).expect(201)).body as OrderResponse;
  });

  it("orders again at today's prices, naming what is no longer available", async () => {
    await t.prisma.productVariant.update({ where: { id: packs.dry }, data: { price: '130' } });
    await t.prisma.product.update({ where: { slug: 'sample-fresh-snack' }, data: { status: 'ARCHIVED' } });
    await reorder(customer).expect(200);
    const { cart, skipped } = (await reorder(customer).expect(200)).body as ReorderResponse;
    expect(cart).toMatchObject({ itemCount: 2, subtotal: '260.00' });
    expect(skipped).toEqual(['Sample fresh snack, 250 g']);
    await reorder(other).expect(404);
    await reorder(t.agent()).expect(401);
    await t.prisma.businessSetting.update({ where: { key: 'snacks.onlineOrderingEnabled' }, data: { value: false } });
    await reorder(customer).expect(409);
  });

  it('lists payments to the customer who made them', async () => {
    const { id } = await t.prisma.snackOrder.findUniqueOrThrow({ where: { orderNumber: order.orderNumber } });
    await t.prisma.payment.create({ data: { orderId: id, purpose: 'ORDER_FULL', provider: 'MOCK', status: 'PENDING', amount: order.totalAmount } });
    expect((await customer.get(`${V1}/account/payments`).expect(200)).body).toMatchObject([{ reference: order.orderNumber, status: 'PENDING', amount: order.totalAmount, refundedAmount: '0.00' }]);
    expect((await other.get(`${V1}/account/payments`)).body).toEqual([]);
  });
});
