import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import type { BookingResponse } from '../src/bookings/bookings.dto.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import type { OrderResponse } from '../src/orders/orders.dto.js';
import { PaymentSweeper } from '../src/payments/payment-sweeper.service.js';
import type { DueResponse, PaymentRequestResponse } from '../src/payments/payments.dto.js';
import { startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
const KEY_SECRET = 'test-key-secret';
const WEBHOOK_SECRET = 'test-webhook-secret';
let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let staff: Agent;
let admin: Agent;

/** Razorpay at the network: orders, payments and refunds as its API would answer. */
type Paid = { id: string; order_id: string; amount: number; currency: string; status: string; method: string; error_description?: string; card?: object };
const razorpay = { payments: new Map<string, Paid>(), refunds: new Map<string, object>(), calls: [] as string[], isDown: false, refuses: false, refundStatus: 'processed', otherKeys: false, captured: '' };
const fakeFetch = (url: string, init: RequestInit): Promise<Response> => {
  const { pathname } = new URL(url);
  razorpay.calls.push(`${init.method} ${pathname}`);
  if (razorpay.isDown) return Promise.reject(new Error('offline'));
  expect(new Headers(init.headers).get('authorization')).toBe(`Basic ${Buffer.from(`rzp_test_key:${KEY_SECRET}`).toString('base64')}`);
  const body = (init.body ? JSON.parse(init.body as string) : {}) as { amount: number; receipt: string; notes: { transactionId: string } };
  const [, , kind, id = '', action] = pathname.split('/');
  if (kind === 'orders' && init.method === 'POST') return json({ id: `order_${body.receipt}`, amount: body.amount });
  if (kind === 'orders' && razorpay.otherKeys) return json({ error: { description: 'The id provided does not exist' } }, 400);
  if (kind === 'orders') return json({ items: [...razorpay.payments.values()].filter((p) => p.order_id === id) });
  if (kind === 'refunds') return json([...razorpay.refunds.values()].find((r) => (r as { id: string }).id === id));
  if (action === 'capture' && razorpay.captured) {
    razorpay.payments.get(razorpay.captured)!.status = 'captured';
    return json({ error: { description: 'This payment has already been captured' } }, 400);
  }
  if (action === 'capture') return json(Object.assign(razorpay.payments.get(id)!, { status: 'captured' }));
  if (razorpay.refuses) return json({ error: { description: 'Not enough balance' } }, 400);
  const key = new Headers(init.headers).get('x-refund-idempotency')!;
  if (!razorpay.refunds.has(key)) razorpay.refunds.set(key, { id: `rfnd_${key}`, payment_id: id, amount: body.amount, status: razorpay.refundStatus, notes: body.notes });
  return json(razorpay.refunds.get(key));
};
const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));

beforeAll(async () => {
  t = await startApp({ PAYMENT_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET });
  vi.stubGlobal('fetch', fakeFetch);
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  await setting('payments.onlineEnabled', true);
  await setting('payments.reviewBookingsFirst', true);
  await setting('payments.advanceDeadlineHours', 24);
  razorpay.payments.clear();
  razorpay.refunds.clear();
  Object.assign(razorpay, { calls: [], isDown: false, refuses: false, refundStatus: 'processed', otherKeys: false, captured: '' });
  customer = await t.signInCustomer('+919000000031');
  staff = await t.signInStaff('ADMIN');
  admin = await t.signInStaff('ADMIN');
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await t.reset();
  await t.prisma.businessSetting.deleteMany({ where: { key: { in: ['payments.onlineEnabled', 'payments.reviewBookingsFirst', 'payments.advanceDeadlineHours'] } } });
  await t.app.close();
});

const setting = (key: string, value: boolean | number) => t.prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;
const sweep = () => t.app.get(PaymentSweeper).run();
const expire = async () => {
  const past = { holdExpiresAt: new Date(Date.now() - 1000) };
  await t.prisma.snackOrder.updateMany({ data: past });
  await t.prisma.booking.updateMany({ data: past });
};

async function placeOrder(): Promise<OrderResponse> {
  const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
  await customer.post(`${V1}/cart/items`).send({ variantId: id, quantity: 2 }).expect(200);
  const cart = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local }).expect(200)).body as { total: string };
  const body = {
    idempotencyKey: randomUUID(),
    contact: { name: 'Test Customer', phone: '9000000031', email: '' },
    address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: demoPincodes.local },
    expectedTotal: cart.total,
    acceptedPolicy: true,
  };
  return (await customer.post(`${V1}/orders`).send(body).expect(201)).body as OrderResponse;
}
async function book(expectedTotal = '12000.00'): Promise<BookingResponse> {
  const body = {
    idempotencyKey: randomUUID(),
    menuSlug: 'festive-veg-spread',
    guestCount: 50,
    swapOptionIds: [],
    addonIds: [],
    eventDate: addDays(businessDay('Asia/Kolkata'), 10),
    slot: 'LUNCH',
    deliverySlot: '12:00-12:30',
    contact: { name: 'Test Customer', phone: '9000000031', email: '' },
    venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
    needs: { lessSpice: false, jainFood: false },
    expectedTotal,
    acceptedPolicy: true,
  };
  return (await customer.post(`${V1}/bookings`).send(body).expect(201)).body as BookingResponse;
}
const start = async (reference: string) => (await customer.post(`${V1}/payments`).send({ reference }).expect(200)).body as PaymentRequestResponse;
const due = async (reference: string) => (await customer.get(`${V1}/payments/due?reference=${reference}`).expect(200)).body as DueResponse;
const orderNow = async (number: string) => (await customer.get(`${V1}/orders/${number}`).expect(200)).body as OrderResponse;
const bookingNow = async (number: string) => (await customer.get(`${V1}/bookings/${number}`).expect(200)).body as BookingResponse;
const paymentsOf = async (reference: string) =>
  ((await staff.get(`${V1}/admin/payments?search=${reference}`).expect(200)).body as { payments: { id: string; status: string; amount: string; refundedAmount: string; transactions: { type: string; status: string; note: string | null }[] }[] }).payments;

/** The customer pays in Razorpay's window. Our side has not heard of it yet. */
function pay({ razorpay: r }: PaymentRequestResponse, status = 'captured'): Paid {
  const payment: Paid = { id: `pay_${randomUUID().slice(0, 14)}`, order_id: r!.orderId, amount: r!.amountInPaise, currency: 'INR', status, method: 'upi' };
  razorpay.payments.set(payment.id, payment);
  return payment;
}
const sign = (text: string, secret: string) => createHmac('sha256', secret).update(text).digest('hex');
const confirm = (request: PaymentRequestResponse, paid: Paid, signature = sign(`${paid.order_id}|${paid.id}`, KEY_SECRET)) =>
  customer.post(`${V1}/payments/${request.id}/confirm`).send({ razorpay_payment_id: paid.id, razorpay_order_id: paid.order_id, razorpay_signature: signature });
function webhook(event: string, payload: object, { id = randomUUID(), secret = WEBHOOK_SECRET }: { id?: string; secret?: string } = {}) {
  const body = JSON.stringify({ entity: 'event', event, payload });
  // As from Razorpay's servers: no Origin and no cookies.
  return t.agent().post(`${V1}/webhooks/razorpay`).unset('Origin').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sign(body, secret)).set('X-Razorpay-Event-Id', id).send(body);
}
const paymentEvent = (event: string, paid: Paid, options?: { id?: string; secret?: string }) => webhook(event, { payment: { entity: paid } }, options);

describe('paying for snacks', () => {
  it('asks for the full amount and confirms it only when Razorpay does', async () => {
    const { orderNumber, totalAmount } = await placeOrder();
    expect(await due(orderNumber)).toMatchObject({ isAvailable: true, mode: 'TEST', purpose: 'ORDER_FULL', amount: totalAmount });
    const request = await start(orderNumber);
    expect(request).toMatchObject({ amount: totalAmount, razorpay: { keyId: 'rzp_test_key', amountInPaise: Number(totalAmount) * 100 } });
    expect(JSON.stringify(request)).not.toContain(KEY_SECRET);
    // A second window for the same thing shares the request.
    expect((await start(orderNumber)).id).toBe(request.id);

    const paid = pay(request, 'authorized');
    const forged = await confirm(request, paid, sign(`${paid.order_id}|${paid.id}`, 'guess')).expect(400);
    expect(codeOf(forged.body)).toBe('SIGNATURE_INVALID');
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED', amountPaid: '0.00' });

    // Approved by the bank: we collect it, and only then is it paid.
    expect((await confirm(request, paid).expect(200)).body).toEqual({ isPaid: true });
    expect(paid.status).toBe('captured');
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED', amountPaid: totalAmount, balanceAmount: '0.00', canCancel: false });
    expect(await due(orderNumber)).toMatchObject({ purpose: null, amount: null });
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(409)).body)).toBe('NOTHING_DUE');
    expect((await customer.get(`${V1}/account/payments`).expect(200)).body).toMatchObject([{ reference: orderNumber, status: 'SUCCEEDED', amount: totalAmount }]);
  });

  it('believes a genuine signature only together with a real payment', async () => {
    const { orderNumber } = await placeOrder();
    const request = await start(orderNumber);
    const failed = pay(request, 'failed');
    expect((await confirm(request, failed).expect(200)).body).toEqual({ isPaid: false });
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED', amountPaid: '0.00' });
    razorpay.isDown = true;
    expect(codeOf((await confirm(request, failed).expect(503)).body)).toBe('PAYMENT_UNCLEAR');
  });

  it('keeps payments private', async () => {
    const { orderNumber } = await placeOrder();
    const { id } = await start(orderNumber);
    const stranger = await t.signInCustomer('+919000000032');
    await stranger.get(`${V1}/payments/due?reference=${orderNumber}`).expect(404);
    await stranger.post(`${V1}/payments`).send({ reference: orderNumber }).expect(404);
    await stranger.post(`${V1}/payments/${id}/check`).expect(404);
    await t.agent().post(`${V1}/payments`).send({ reference: orderNumber }).expect(401);
    await customer.get(`${V1}/admin/payments`).expect(403);
    // Simulated payments do not exist beside a real provider.
    await customer.post(`${V1}/payments/${id}/simulate`).send({ outcome: 'SUCCEEDED' }).expect(404);
  });

  it('says so when Razorpay does not answer, and when payment is switched off', async () => {
    const { orderNumber } = await placeOrder();
    razorpay.isDown = true;
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(503)).body)).toBe('PAYMENT_UNAVAILABLE');
    expect(await t.prisma.payment.count()).toBe(0);
    await setting('payments.onlineEnabled', false);
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(409)).body)).toBe('PAYMENT_CLOSED');
  });
});

describe('paying again', () => {
  it('looks for the first payment before asking for money a second time', async () => {
    const { orderNumber, totalAmount } = await placeOrder();
    pay(await start(orderNumber)); // Its webhook was lost, and the customer has closed the page.
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(409)).body)).toBe('NOTHING_DUE');
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED', amountPaid: totalAmount });
  });

  it('opens one request, however many windows ask at once', async () => {
    const { orderNumber } = await placeOrder();
    const requests = await Promise.all([start(orderNumber), start(orderNumber), start(orderNumber)]);
    expect(new Set(requests.map((r) => r.razorpay!.orderId)).size).toBe(1);
    expect(await t.prisma.payment.count()).toBe(1);
  });

  it('accepts a payment that Razorpay collects while we try to', async () => {
    const { orderNumber } = await placeOrder();
    const request = await start(orderNumber);
    const paid = pay(request, 'authorized');
    razorpay.captured = paid.id;
    expect((await confirm(request, paid).expect(200)).body).toEqual({ isPaid: true });
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
  });

  it('is not held up by a second approval beside a payment that arrived', async () => {
    const { orderNumber } = await placeOrder();
    const request = await start(orderNumber);
    const second = pay(request, 'authorized');
    const paid = pay(request);
    expect((await confirm(request, paid).expect(200)).body).toEqual({ isPaid: true });
    expect(second.status).toBe('authorized');
    expect(razorpay.refunds.size).toBe(0);
  });

  it('starts afresh after changing from test to live keys, and still gives back what nobody paid for', async () => {
    const first = await placeOrder();
    const old = await start(first.orderNumber);
    razorpay.otherKeys = true;
    const renewed = await start(first.orderNumber);
    expect(renewed.razorpay!.orderId).not.toBe(old.razorpay!.orderId);
    expect((await paymentsOf(first.orderNumber)).map((p) => p.status).sort()).toEqual(['FAILED', 'PENDING']);
    await expire();
    await sweep();
    expect(await orderNow(first.orderNumber)).toMatchObject({ status: 'CANCELLED' });
  });
});

describe('webhooks', () => {
  it('counts one payment once, however often and in whatever order it is reported', async () => {
    const { orderNumber, totalAmount } = await placeOrder();
    const request = await start(orderNumber);
    const paid = pay(request);
    const id = randomUUID();
    await Promise.all([paymentEvent('payment.captured', paid, { id }).expect(200), paymentEvent('payment.captured', paid).expect(200), paymentEvent('order.paid', paid).expect(200), confirm(request, paid).expect(200)]);
    await paymentEvent('payment.captured', paid, { id }).expect(200);
    await paymentEvent('payment.failed', { ...paid, status: 'failed' }).expect(200);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED', amountPaid: totalAmount });
    expect(await t.prisma.paymentTransaction.count()).toBe(1);
    expect((await orderNow(orderNumber)).timeline.map((s) => s.status)).toEqual(['PLACED', 'PAYMENT_CONFIRMED']);
  });

  it('refuses events without a valid signature', async () => {
    const { orderNumber } = await placeOrder();
    const paid = pay(await start(orderNumber));
    await paymentEvent('payment.captured', paid, { secret: 'guess' }).expect(400);
    await t.agent().post(`${V1}/webhooks/razorpay`).unset('Origin').send({ event: 'payment.captured' }).expect(400);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED' });
    expect(await t.prisma.webhookEvent.count()).toBe(0);
  });

  it('never stores card details', async () => {
    const { orderNumber } = await placeOrder();
    const paid = { ...pay(await start(orderNumber)), method: 'card', card: { last4: '1111', network: 'Visa' }, email: 'someone@example.com' };
    await paymentEvent('payment.captured', paid).expect(200);
    const stored = JSON.stringify([await t.prisma.webhookEvent.findMany(), await t.prisma.payment.findMany(), await t.prisma.paymentTransaction.findMany()]);
    expect(stored).toContain(paid.id);
    expect(stored).not.toMatch(/1111|Visa|someone/);
  });

  it('refuses an amount we did not ask for, and tries again when asked to', async () => {
    const { orderNumber } = await placeOrder();
    const paid = pay(await start(orderNumber));
    const id = randomUUID();
    await paymentEvent('payment.captured', { ...paid, amount: 100 }, { id }).expect(500);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED', amountPaid: '0.00' });
    expect(await t.prisma.webhookEvent.findFirst()).toMatchObject({ processedAt: null, error: expect.stringContaining('asked for') as string });
    await paymentEvent('payment.captured', paid, { id }).expect(200);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
  });

  it('collects a payment that the bank has only approved', async () => {
    const { orderNumber } = await placeOrder();
    const paid = pay(await start(orderNumber), 'authorized');
    await paymentEvent('payment.authorized', paid).expect(200);
    expect(paid.status).toBe('captured');
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
  });

  it('refuses the right number in another currency', async () => {
    const { orderNumber } = await placeOrder();
    await paymentEvent('payment.captured', { ...pay(await start(orderNumber)), currency: 'USD' }).expect(500);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED', amountPaid: '0.00' });
  });

  it('accepts and ignores events about other payments', async () => {
    await paymentEvent('payment.captured', { id: 'pay_other', order_id: 'order_other', amount: 100, currency: 'INR', status: 'captured', method: 'upi' }).expect(200);
    await webhook('invoice.paid', {}).expect(200);
  });
});

describe('paying for a booking', () => {
  const askForPayment = (bookingNumber: string) => staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);

  it('takes the full amount once, confirms the booking, and staff see it paid in full', async () => {
    const { bookingNumber } = await book();
    await askForPayment(bookingNumber);
    expect(await due(bookingNumber)).toMatchObject({ purpose: 'BOOKING_FULL', amount: '12000.00' });
    // A click repeated, or a second tab, asks Razorpay for one and the same order.
    const [first, again] = await Promise.all([start(bookingNumber), start(bookingNumber)]);
    expect(first).toMatchObject({ amount: '12000.00', razorpay: { amountInPaise: 1_200_000 } });
    expect(again.razorpay!.orderId).toBe(first.razorpay!.orderId);

    // A failed attempt takes nothing and leaves the booking open to another.
    const failed = pay(first, 'failed');
    await paymentEvent('payment.failed', failed).expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'AWAITING_PAYMENT', amountPaid: '0.00' });
    const paid = pay(first);
    expect(codeOf((await confirm(first, paid, 'f'.repeat(64)).expect(400)).body)).toBe('SIGNATURE_INVALID');
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'AWAITING_PAYMENT', amountPaid: '0.00' });

    // The browser and Razorpay's own message report the same payment.
    await Promise.all([confirm(first, paid).expect(200), paymentEvent('payment.captured', paid).expect(200)]);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'CONFIRMED', amountPaid: '12000.00', balanceAmount: '0.00', canCancel: false });
    expect(await due(bookingNumber)).toMatchObject({ purpose: null, amount: null });
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: bookingNumber }).expect(409)).body)).toBe('NOTHING_DUE');
    const rows = await paymentsOf(bookingNumber);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: 'BOOKING_FULL', status: 'SUCCEEDED', amount: '12000.00', refundedAmount: '0.00', balanceAmount: '0.00' });
  });

  it('keeps the advance and the balance of an older booking', async () => {
    const { bookingNumber } = await book();
    await t.prisma.booking.update({ where: { bookingNumber }, data: { advanceAmount: '3000' } });
    expect(await due(bookingNumber)).toMatchObject({ amount: null });
    const asked = (await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200)).body as BookingResponse;
    expect(asked).toMatchObject({ status: 'AWAITING_PAYMENT', canCancel: true });
    // The quarter agreed then, within the owner's 24 hours.
    const advance = await due(bookingNumber);
    expect(advance).toMatchObject({ purpose: 'BOOKING_ADVANCE', amount: '3000.00' });
    expect(Date.parse(advance.deadline!) - Date.now()).toBeGreaterThan(23 * 3_600_000);

    const first = await start(bookingNumber);
    await paymentEvent('payment.captured', pay(first)).expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'CONFIRMED', amountPaid: '3000.00', balanceAmount: '9000.00', canCancel: false });

    expect(await due(bookingNumber)).toMatchObject({ purpose: 'BOOKING_BALANCE', amount: '9000.00', deadline: null });
    const second = await start(bookingNumber);
    await confirm(second, pay(second)).expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'CONFIRMED', amountPaid: '12000.00', balanceAmount: '0.00' });
  });

  it('can ask for the payment straight away, if the owner prefers that', async () => {
    await setting('payments.reviewBookingsFirst', false);
    await t.prisma.deliveryPincode.create({ data: { pincode: '500050', distanceKm: '10' } }); // ₹100
    const { bookingNumber, status } = await book('12100.00');
    expect(status).toBe('AWAITING_PAYMENT');
    expect((await due(bookingNumber)).deadline).not.toBeNull();
  });

  it('keeps the money and leaves it to staff when the date was closed meanwhile', async () => {
    const { bookingNumber } = await book();
    await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);
    const request = await start(bookingNumber);
    await t.prisma.bookingAvailability.updateMany({ data: { isBlocked: true } });
    await paymentEvent('payment.captured', pay(request)).expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'AWAITING_PAYMENT', amountPaid: '12000.00', canCancel: false });
    await expire();
    await t.prisma.booking.updateMany({ data: { holdExpiresAt: null } });
    await sweep();
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'AWAITING_PAYMENT' });
  });
});

describe('deadlines', () => {
  const reserved = async () => (await t.prisma.inventory.aggregate({ _sum: { reserved: true } }))._sum.reserved;

  it('gives back packs and dates that nobody paid for', async () => {
    const { orderNumber } = await placeOrder();
    const { bookingNumber } = await book();
    await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);
    await sweep();
    expect(await reserved()).toBe(2);
    await expire();
    expect(codeOf((await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(409)).body)).toBe('PAYMENT_TOO_LATE');
    await Promise.all([sweep(), sweep()]);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Not paid in time' });
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Not paid in time' });
    expect(await reserved()).toBe(0);
    expect(await t.prisma.bookingAvailability.findFirst()).toMatchObject({ bookedCount: 0, bookedGuests: 0 });
  });

  it('asks Razorpay before giving up, and waits when it does not answer', async () => {
    const { orderNumber } = await placeOrder();
    pay(await start(orderNumber));
    await expire();
    razorpay.isDown = true;
    await sweep();
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED' });
    razorpay.isDown = false;
    await sweep();
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
  });

  it('stops the clock once staff accept, and when online payment is off', async () => {
    const first = await placeOrder();
    await staff.patch(`${V1}/admin/orders/${first.orderNumber}/status`).send({ status: 'ACCEPTED' }).expect(200);
    const second = await placeOrder();
    await t.prisma.snackOrder.updateMany({ where: { orderNumber: second.orderNumber }, data: { holdExpiresAt: new Date(0) } });
    await setting('payments.onlineEnabled', false);
    await sweep();
    expect(await orderNow(first.orderNumber)).toMatchObject({ status: 'ACCEPTED' });
    expect(await orderNow(second.orderNumber)).toMatchObject({ status: 'PLACED' });
  });

  it('sends a payment back that arrives after cancellation', async () => {
    const { orderNumber } = await placeOrder();
    const paid = pay(await start(orderNumber));
    await customer.post(`${V1}/orders/${orderNumber}/cancel`).expect(200);
    await paymentEvent('payment.captured', paid).expect(200);
    await paymentEvent('payment.captured', paid).expect(200);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'CANCELLED', amountPaid: '0.00' });
    expect(razorpay.refunds.size).toBe(1);
    expect(await paymentsOf(orderNumber)).toMatchObject([{ status: 'REFUNDED', transactions: [{ type: 'CHARGE' }, { type: 'REFUND', status: 'SUCCEEDED', note: 'Paid after cancellation' }] }]);
  });
});

describe('staff', () => {
  const record = (reference: string, amount: string, more: object = {}) => staff.post(`${V1}/admin/payments`).send({ id: randomUUID(), reference, amount, method: 'cash', ...more });

  it('record money received in person, once and never too much', async () => {
    const { bookingNumber } = await book();
    const id = randomUUID();
    await record(bookingNumber, '1000', { id }).expect(200);
    await record(bookingNumber, '1000', { id }).expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'PENDING', amountPaid: '1000.00' });
    await staff.patch(`${V1}/admin/bookings/${bookingNumber}/status`).send({ status: 'AWAITING_PAYMENT' }).expect(200);
    expect(await due(bookingNumber)).toMatchObject({ amount: '11000.00' });
    await record(bookingNumber, '5000').expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'AWAITING_PAYMENT', amountPaid: '6000.00' });
    await record(bookingNumber, '6000').expect(200);
    expect(await bookingNow(bookingNumber)).toMatchObject({ status: 'CONFIRMED', amountPaid: '12000.00' });
    expect(codeOf((await record(bookingNumber, '0.01').expect(409)).body)).toBe('AMOUNT_NOT_DUE');
    await record(bookingNumber, '0').expect(409);
    await record(bookingNumber, '100', { method: 'gold' }).expect(400);

    const { orderNumber, totalAmount } = await placeOrder();
    expect(codeOf((await record(orderNumber, '1').expect(409)).body)).toBe('AMOUNT_NOT_DUE');
    await record(orderNumber, totalAmount).expect(200);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
    expect(await t.prisma.auditLog.count({ where: { action: 'payment.recorded' } })).toBe(4);
  });

  it('do not end up with the same amount twice: the second goes back', async () => {
    const { orderNumber, totalAmount } = await placeOrder();
    const paid = pay(await start(orderNumber));
    await record(orderNumber, totalAmount).expect(200);
    await paymentEvent('payment.captured', paid).expect(200);
    expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED', amountPaid: totalAmount });
    expect((await paymentsOf(orderNumber)).map((p) => p.status).toSorted()).toEqual(['REFUNDED', 'SUCCEEDED']);

    // Two successes for one request, as after a late bank approval.
    const next = await placeOrder();
    const request = await start(next.orderNumber);
    await paymentEvent('payment.captured', pay(request)).expect(200);
    await paymentEvent('payment.captured', pay(request)).expect(200);
    expect(await orderNow(next.orderNumber)).toMatchObject({ amountPaid: totalAmount });
    expect((await paymentsOf(next.orderNumber)).map((p) => p.status).toSorted()).toEqual(['REFUNDED', 'SUCCEEDED']);
  });

  it('refund part or all of a payment, but only owners and managers', async () => {
    const { orderNumber } = await placeOrder();
    const request = await start(orderNumber);
    await confirm(request, pay(request)).expect(200);
    const refund = (amount: string, as = admin, id = randomUUID()) => as.post(`${V1}/admin/payments/${request.id}/refunds`).send({ id, amount, reason: 'Pack was damaged' });
    await refund('10', await t.signInStaff('STAFF')).expect(403);
    const id = randomUUID();
    await Promise.all([refund('10.50', admin, id).expect(200), refund('10.50', admin, id).expect(200)]);
    expect(await paymentsOf(orderNumber)).toMatchObject([{ status: 'PARTIALLY_REFUNDED', refundedAmount: '10.50' }]);
    // The rest of it is not asked for again.
    expect(await due(orderNumber)).toMatchObject({ amount: null });
    expect(codeOf((await refund(request.amount).expect(409)).body)).toBe('REFUND_TOO_LARGE');
    await refund((Number(request.amount) - 10.5).toFixed(2)).expect(200);
    expect(await paymentsOf(orderNumber)).toMatchObject([{ status: 'REFUNDED', refundedAmount: request.amount }]);
    expect(razorpay.refunds.size).toBe(2);
    expect(await t.prisma.auditLog.count({ where: { action: 'payment.refunded' } })).toBe(2);
  });

  it('see what became of a refund', async () => {
    const { orderNumber } = await placeOrder();
    const request = await start(orderNumber);
    await confirm(request, pay(request)).expect(200);
    const refund = (amount: string) => admin.post(`${V1}/admin/payments/${request.id}/refunds`).send({ id: randomUUID(), amount, reason: 'Test' }).expect(200);
    razorpay.refuses = true;
    expect((await refund('5')).body).toMatchObject({ refundedAmount: '0.00', transactions: [{}, { status: 'FAILED', note: expect.stringContaining('Not enough balance') as string }] });
    razorpay.refuses = false;

    // No answer: nobody knows yet, so it is asked again later, under the same key.
    razorpay.isDown = true;
    expect((await refund('6')).body).toMatchObject({ refundedAmount: '6.00', transactions: [{}, {}, { status: 'PENDING', providerRef: null }] });
    razorpay.isDown = false;
    razorpay.refundStatus = 'pending';
    const old = () => t.prisma.$executeRaw`UPDATE payment_transactions SET updated_at = now() - interval '1 hour'`;
    await old();
    await sweep();
    expect(razorpay.refunds.size).toBe(1);
    const [[key, entity]] = [...razorpay.refunds] as [[string, { id: string }]];
    await webhook('refund.failed', { refund: { entity: { ...entity, status: 'failed' } }, payment: { entity: [...razorpay.payments.values()][0]! } }).expect(200);
    expect(await paymentsOf(orderNumber)).toMatchObject([{ status: 'SUCCEEDED', refundedAmount: '0.00' }]);
    await refund('7');
    razorpay.refunds.delete(key);
    const last = [...razorpay.refunds.values()][0] as { status: string };
    last.status = 'processed';
    await old();
    await sweep();
    expect(await paymentsOf(orderNumber)).toMatchObject([{ status: 'PARTIALLY_REFUNDED', refundedAmount: '7.00' }]);
  });
});

describe('simulated payments', () => {
  it('work in development and are labelled', async () => {
    const dev = await startApp();
    await setting('payments.onlineEnabled', true);
    try {
      expect((await dev.agent().get(`${V1}/payments/status`).expect(200)).body).toMatchObject({ isAvailable: true, mode: 'SIMULATED' });
      customer = await dev.signInCustomer('+919000000033');
      const { orderNumber } = await placeOrder();
      const { id, razorpay: none } = await start(orderNumber);
      expect(none).toBeNull();
      await customer.post(`${V1}/payments/${id}/simulate`).send({ outcome: 'FAILED' }).expect(200);
      expect(await orderNow(orderNumber)).toMatchObject({ status: 'PLACED' });
      await customer.post(`${V1}/payments/${id}/simulate`).send({ outcome: 'SUCCEEDED' }).expect(200);
      expect(await orderNow(orderNumber)).toMatchObject({ status: 'PAYMENT_CONFIRMED' });
      await dev.agent().post(`${V1}/webhooks/razorpay`).send({}).expect(400);
    } finally {
      await dev.app.close();
    }
  });
});
