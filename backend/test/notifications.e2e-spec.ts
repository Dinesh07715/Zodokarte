import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPincodes, loadDemoData } from '../prisma/demo-data.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import { NotificationSender } from '../src/notifications/notification-sender.service.js';
import { startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
const SVIX_KEY = Buffer.from('a-test-webhook-secret').toString('base64');
let t: Awaited<ReturnType<typeof startApp>>;
let customer: Agent;
let staff: Agent;
let owner: Agent;

/** The three providers at the network. */
const sent: { url: URL; headers: Headers; body: Record<string, unknown> }[] = [];
let answer: ((url: URL) => Response) | null = null;
const fakeFetch = (input: string | URL, init: RequestInit): Promise<Response> => {
  const url = new URL(input);
  sent.push({ url, headers: new Headers(init.headers), body: (init.body ? JSON.parse(init.body as string) : {}) as Record<string, unknown> });
  if (answer) return Promise.resolve(answer(url));
  if (url.host === 'api.resend.com') return Promise.resolve(Response.json({ id: `email-${sent.length}` }));
  if (url.host === 'graph.facebook.com') return Promise.resolve(Response.json({ messages: [{ id: `wamid.${sent.length}` }] }));
  return Promise.resolve(Response.json({ type: 'success', message: `sms-${sent.length}` }));
};

beforeAll(async () => {
  t = await startApp({
    EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'resend-key', RESEND_WEBHOOK_SECRET: `whsec_${SVIX_KEY}`, EMAIL_FROM: 'Zodokarte <orders@example.com>',
    WHATSAPP_PROVIDER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_ACCESS_TOKEN: 'meta-token', WHATSAPP_APP_SECRET: 'meta-secret', WHATSAPP_VERIFY_TOKEN: 'our-token',
    SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'msg91-key', MSG91_OTP_TEMPLATE_ID: 'otp-template',
    WEBSITE_URL: 'https://shop.example.com',
  });
  vi.stubGlobal('fetch', fakeFetch);
});
beforeEach(async () => {
  await t.reset();
  await loadDemoData(t.prisma);
  await setting('notifications.staffEmail', 'kitchen@example.com');
  await setting('payments.onlineEnabled', false);
  customer = await t.signInCustomer('+919000000041');
  staff = await t.signInStaff('STAFF');
  owner = await t.signInStaff('ADMIN');
  sent.length = 0;
  answer = null;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await t.reset();
  await t.prisma.businessSetting.deleteMany({ where: { key: 'notifications.staffEmail' } });
  await t.app.close();
});

const setting = (key: string, value: string | boolean) => t.prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const send = () => t.app.get(NotificationSender).run();
const history = () => t.prisma.notification.findMany({ orderBy: { createdAt: 'asc' } });
const due = () => t.prisma.notification.updateMany({ data: { nextAttemptAt: new Date(0) } });
const template = (event: string, channel: string, more: object) => owner.put(`${V1}/admin/notifications/templates/${event}/${channel}`).send({ body: 'Hello {{name}}, booking {{reference}} for {{date}}. {{note}}', isActive: true, ...more });

async function book(status = 201): Promise<string> {
  const body = {
    idempotencyKey: randomUUID(), menuSlug: 'festive-veg-spread', guestCount: 50, swapOptionIds: [], addonIds: [],
    eventDate: addDays(businessDay('Asia/Kolkata'), 10), slot: 'LUNCH', deliverySlot: '12:00-12:30',
    contact: { name: 'Asha <b>', phone: '9000000041', email: 'asha@example.com' },
    venue: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' },
    needs: { lessSpice: false, jainFood: false }, expectedTotal: status === 201 ? '12000.00' : '1.00', acceptedPolicy: true,
  };
  return ((await customer.post(`${V1}/bookings`).send(body).expect(status)).body as { bookingNumber: string }).bookingNumber;
}
const move = (number: string, status: string, note?: string) => staff.patch(`${V1}/admin/bookings/${number}/status`).send({ status, note }).expect(200);

describe('sending', () => {
  it('tells the customer and the kitchen about a booking, by email', async () => {
    const number = await book();
    expect(sent).toHaveLength(0); // Queued with the booking; a slow provider cannot slow the customer down.
    await send();
    expect(sent.map((s) => s.body.to)).toEqual([['asha@example.com'], ['kitchen@example.com']]);
    const [toCustomer, toStaff] = sent;
    expect(toCustomer!.headers.get('authorization')).toBe('Bearer resend-key');
    expect(toCustomer!.headers.get('idempotency-key')).toBeTruthy();
    expect(toCustomer!.body).toMatchObject({ from: 'Zodokarte <orders@example.com>', subject: `We have your booking request ${number}` });
    expect(toCustomer!.body.text).toContain(`The total is ₹12,000.`);
    expect(toCustomer!.body.text).toContain(`https://shop.example.com/my-bookings/${number}`);
    expect(toCustomer!.body.html).toContain('Asha &#60;b&#62;');
    expect(toStaff!.body.text).toContain(`https://shop.example.com/admin/bookings/${number}`);
    expect(await history()).toMatchObject([{ status: 'SENT', attempts: 1 }, { status: 'SENT', attempts: 1 }]);
    await due();
    await send();
    expect(sent).toHaveLength(2);
  });

  it('sends nothing about a change that did not happen', async () => {
    await book(409);
    expect(await t.prisma.notification.count()).toBe(0);
  });

  it('follows a booking through payment and cancellation', async () => {
    const number = await book();
    await staff.post(`${V1}/admin/payments`).send({ id: randomUUID(), reference: number, amount: '3000', method: 'cash' }).expect(200);
    await move(number, 'CONFIRMED', 'See you there');
    await move(number, 'CANCELLED', 'Kitchen closed');
    const [payment] = await t.prisma.payment.findMany();
    await owner.post(`${V1}/admin/payments/${payment!.id}/refunds`).send({ id: randomUUID(), amount: '3000', reason: 'Cancelled' }).expect(200);
    await send();
    const texts = sent.filter((s) => (s.body.to as string[])[0] === 'asha@example.com').map((s) => [s.body.subject, s.body.text] as [string, string]);
    expect(texts.map(([subject]) => subject)).toEqual([
      `We have your booking request ${number}`, `We have received ₹3,000 for ${number}`, `Your booking ${number} is confirmed`, `Booking ${number} is cancelled`, `Refund of ₹3,000 for ${number}`,
    ]);
    expect(texts[1]![1]).toContain('Left to pay: ₹9,000.');
    expect(texts[2]![1]).toContain('See you there');
    expect(texts[3]![1]).toContain('Reason: Kitchen closed');
  });

  it('tells the customer of every step, and sends the invoice with the delivery', async () => {
    const number = await book();
    for (const status of ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) await move(number, status);
    await send();
    const mails = sent.filter((s) => (s.body.to as string[])[0] === 'asha@example.com').map((s) => s.body as { subject: string; text: string; html: string });
    expect(mails.map((m) => m.subject)).toEqual([
      `We have your booking request ${number}`, `Your booking ${number} is confirmed`, `We are cooking for your booking ${number}`, 'Your food is on its way', `Delivered: your booking ${number} and its invoice`,
    ]);
    expect(mails.slice(0, 4).some((m) => m.text.includes('INVOICE'))).toBe(false);
    const { text, html } = mails[4]!;
    for (const part of [`INVOICE ${number}`, 'Festive Veg Spread (50 guests × ₹240): ₹12,000', 'Total: ₹12,000', 'Paid: ₹0', 'Left to pay: ₹12,000', '1 Test Street, Hyderabad 500050']) expect(text).toContain(part);
    expect(html).toContain(`Invoice ${number}`);
    expect(html).not.toContain('<b>');
  });

  it('tells the customer of every step of a snack order', async () => {
    const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
    await customer.post(`${V1}/cart/items`).send({ variantId: id, quantity: 2 }).expect(200);
    const cart = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local }).expect(200)).body as { total: string };
    const order = { idempotencyKey: randomUUID(), contact: { name: 'Asha', phone: '9000000041', email: 'asha@example.com' }, address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: demoPincodes.local }, expectedTotal: cart.total, acceptedPolicy: true };
    await customer.post(`${V1}/orders`).send({ ...order, contact: { name: 'Asha', phone: '9000000041' } }).expect(400);
    const { orderNumber } = (await customer.post(`${V1}/orders`).send(order).expect(201)).body as { orderNumber: string };
    for (const status of ['ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH', 'OUT_FOR_DELIVERY', 'DELIVERED']) await staff.patch(`${V1}/admin/orders/${orderNumber}/status`).send({ status }).expect(200);
    expect((await history()).map((n) => n.event).filter((e) => e.startsWith('order.'))).toEqual(['order.received', 'order.accepted', 'order.preparing', 'order.ready', 'order.dispatched', 'order.delivered']);
    await send();
    const text = sent.map((s) => s.body.text as string).find((x) => x.includes('INVOICE'))!;
    for (const part of [`INVOICE ${orderNumber}`, '(2 × ₹110): ₹220', 'Delivery: ₹60', 'Total: ₹280']) expect(text).toContain(part);
  });

  it('uses approved wording on WhatsApp and SMS, and only once it is entered', async () => {
    const number = await book();
    expect((await history()).map((n) => n.channel)).toEqual(['EMAIL', 'EMAIL']);
    await template('booking.confirmed', 'WHATSAPP', { providerTemplateId: 'booking_confirmed' }).expect(200);
    await template('booking.confirmed', 'SMS', { providerTemplateId: 'flow-1' }).expect(200);
    await template('booking.confirmed', 'EMAIL', { isActive: false }).expect(200);
    await t.prisma.notification.deleteMany();
    await move(number, 'CONFIRMED');
    await send();
    const [whatsapp, sms] = sent;
    expect(sent).toHaveLength(2);
    expect(whatsapp!.url.href).toBe('https://graph.facebook.com/v25.0/123/messages');
    expect(whatsapp!.body).toMatchObject({ messaging_product: 'whatsapp', to: '919000000041', type: 'template', template: { name: 'booking_confirmed', language: { code: 'en' } } });
    const [{ parameters }] = (whatsapp!.body.template as { components: [{ parameters: { text: string }[] }] }).components;
    // In the order of the wording. Nothing may be empty.
    expect(parameters.map((p) => p.text)).toEqual(['Asha <b>', number, expect.stringMatching(/\d{4}$/), '-']);
    expect(sms!.headers.get('authkey')).toBe('msg91-key');
    expect(sms!.body).toMatchObject({ flow_id: 'flow-1', recipients: [{ mobiles: '919000000041', reference: number }] });
  });

  it('tells the kitchen about callback requests and unpaid orders at the right time', async () => {
    const date = addDays(businessDay('Asia/Kolkata'), 1);
    await t.prisma.businessSetting.deleteMany({ where: { key: 'business.hours' } });
    await t.agent().post(`${V1}/callbacks`).send({ idempotencyKey: randomUUID(), name: 'Ravi', phone: '9000000042', reason: 'CATERING', date, time: '11:00', message: 'For a wedding' }).expect(201);
    expect((await history()).map((n) => [n.event, n.recipient])).toEqual([['staff.callback', 'kitchen@example.com']]);
    await t.prisma.notification.deleteMany();

    await setting('payments.onlineEnabled', true);
    const { id } = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: 'sample-dry-mixture-250 g' } });
    await customer.post(`${V1}/cart/items`).send({ variantId: id, quantity: 2 }).expect(200);
    const cart = (await customer.put(`${V1}/cart/pincode`).send({ pincode: demoPincodes.local }).expect(200)).body as { total: string };
    const order = { idempotencyKey: randomUUID(), contact: { name: 'Asha', phone: '9000000041', email: 'asha@example.com' }, address: { addressLine: '1 Test Street', city: 'Hyderabad', pincode: demoPincodes.local }, expectedTotal: cart.total, acceptedPolicy: true };
    const { orderNumber } = (await customer.post(`${V1}/orders`).send(order).expect(201)).body as { orderNumber: string };
    expect((await history()).map((n) => n.event)).toEqual(['order.received']);
    const { id: paymentId } = (await customer.post(`${V1}/payments`).send({ reference: orderNumber }).expect(200)).body as { id: string };
    await customer.post(`${V1}/payments/${paymentId}/simulate`).send({ outcome: 'SUCCEEDED' }).expect(200);
    expect((await history()).map((n) => n.event)).toEqual(['order.received', 'payment.received', 'staff.order']);
    await send();
    expect(sent[0]!.body.text).toMatch(/Please pay by .+, so that/);
  });
});

describe('when a provider has trouble', () => {
  it('tries again later, but not for ever', async () => {
    await book();
    await t.prisma.notification.deleteMany({ where: { event: 'staff.booking' } });
    answer = () => Response.json({ message: 'Slow down' }, { status: 429 });
    await send();
    expect(await history()).toMatchObject([{ status: 'QUEUED', attempts: 1, error: expect.stringContaining('Slow down') as string }]);
    await send();
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 6; i++) {
      await due();
      await send();
    }
    expect(sent).toHaveLength(5);
    expect(new Set(sent.map((s) => s.headers.get('idempotency-key'))).size).toBe(1);
    expect(await history()).toMatchObject([{ status: 'FAILED', attempts: 5 }]);
  });

  it('gives up at once when the message is refused, and staff can send it again', async () => {
    await book();
    await t.prisma.notification.deleteMany({ where: { event: 'staff.booking' } });
    answer = () => Response.json({ message: 'Invalid to field' }, { status: 422 });
    await send();
    const [failed] = await history();
    expect(failed).toMatchObject({ status: 'FAILED', attempts: 1 });
    answer = null;
    await staff.post(`${V1}/admin/notifications/${failed!.id}/retry`).expect(200);
    await send();
    expect(await history()).toMatchObject([{ status: 'SENT', error: null }]);
    await staff.post(`${V1}/admin/notifications/${failed!.id}/retry`).expect(409);
  });

  it('sends each message once, however many servers are at work', async () => {
    await book();
    await Promise.all([send(), send(), send()]);
    expect(sent).toHaveLength(2);
  });
});

describe('delivery reports', () => {
  const email = (type: string, emailId: string, { key = SVIX_KEY, at = Math.floor(Date.now() / 1000) } = {}) => {
    const body = JSON.stringify({ type, data: { email_id: emailId, bounce: { message: 'No such mailbox' } } });
    const signature = createHmac('sha256', Buffer.from(key, 'base64')).update(`msg_1.${at}.${body}`).digest('base64');
    return t.agent().post(`${V1}/webhooks/resend`).unset('Origin').set({ 'Content-Type': 'application/json', 'svix-id': 'msg_1', 'svix-timestamp': String(at), 'svix-signature': `v1,other v1,${signature}` }).send(body);
  };
  const whatsapp = (statuses: object[], secret = 'meta-secret') => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { statuses } }] }] });
    return t.agent().post(`${V1}/webhooks/whatsapp`).unset('Origin').set({ 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}` }).send(body);
  };

  it('turn "sent" into "delivered" or "failed", if they are genuine', async () => {
    await book();
    await send();
    const [first, second] = await history();
    await email('email.delivered', first!.providerMessageId!, { key: 'Z3Vlc3M=' }).expect(400);
    await email('email.delivered', first!.providerMessageId!, { at: 1000 }).expect(400);
    expect((await history())[0]).toMatchObject({ status: 'SENT' });
    await email('email.delivered', first!.providerMessageId!).expect(200);
    await email('email.bounced', first!.providerMessageId!).expect(200);
    await email('email.bounced', second!.providerMessageId!).expect(200);
    await email('email.delivered', 'unknown').expect(200);
    expect(await history()).toMatchObject([{ status: 'DELIVERED' }, { status: 'FAILED', error: 'No such mailbox' }]);
  });

  it('come from WhatsApp too', async () => {
    await template('booking.received', 'WHATSAPP', { providerTemplateId: 'received' }).expect(200);
    await book();
    await send();
    const message = (await history()).find((n) => n.channel === 'WHATSAPP')!;
    const report = [{ id: message.providerMessageId, status: 'delivered' }];
    await whatsapp(report, 'guess').expect(400);
    await whatsapp(report).expect(200);
    expect(await t.prisma.notification.findUnique({ where: { id: message.id } })).toMatchObject({ status: 'DELIVERED' });
    const verify = (token: string) => t.agent().get(`${V1}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=1158201444`);
    expect((await verify('our-token').expect(200)).text).toBe('1158201444');
    await verify('guess').expect(403);
  });
});

describe('admin', () => {
  it('lets the owner reword messages and go back to the standard wording', async () => {
    type Templates = { events: { event: string; templates: { channel: string; body: string; isChanged: boolean; isActive: boolean }[] }[] };
    const read = (body: unknown) => (body as Templates).events.find((e) => e.event === 'booking.received')!.templates.find((x) => x.channel === 'EMAIL')!;
    const before = read((await owner.get(`${V1}/admin/notifications/templates`).expect(200)).body);
    expect(before).toMatchObject({ isChanged: false, isActive: true });
    const saved = await template('booking.received', 'EMAIL', { subject: 'Hi {{name}}', body: 'Namaste {{name}}!' }).expect(200);
    expect(read(saved.body)).toMatchObject({ body: 'Namaste {{name}}!', isChanged: true });
    await book();
    await send();
    expect(sent[0]!.body).toMatchObject({ subject: 'Hi Asha <b>', text: 'Namaste Asha <b>!' });
    const restored = await owner.delete(`${V1}/admin/notifications/templates/booking.received/EMAIL`).expect(200);
    expect(read(restored.body)).toEqual(before);

    await template('booking.received', 'EMAIL', { body: '{{password}}' }).expect(400);
    await template('booking.received', 'PIGEON', {}).expect(400);
    await template('nothing', 'EMAIL', {}).expect(404);
    await staff.get(`${V1}/admin/notifications/templates`).expect(403);
    await customer.get(`${V1}/admin/notifications`).expect(403);
  });

  it('shows what was sent about one booking', async () => {
    const number = await book();
    await send();
    const res = await staff.get(`${V1}/admin/notifications?search=${number}`).expect(200);
    expect(res.body).toMatchObject({ total: 2, notifications: [{ reference: number, status: 'SENT', isLogged: false }, {}] });
  });
});

describe('sign-in codes by SMS', () => {
  it('go through the provider, never into the log or the answer', async () => {
    vi.restoreAllMocks(); // helpers.ts keeps codes back from the real sender.
    const res = await t.agent().post(`${V1}/auth/otp/request`).send({ phone: '9000000043' }).expect(200);
    const { url } = sent[0]!;
    expect(url.origin + url.pathname).toBe('https://api.msg91.com/api/v5/otp');
    const code = url.searchParams.get('otp')!;
    expect(code).toMatch(/^\d{6}$/);
    expect(res.body).toMatchObject({ channel: 'SMS' });
    expect(res.text).not.toContain(code);
    await t.agent().post(`${V1}/auth/otp/verify`).send({ phone: '9000000043', code }).expect(204);

    // MSG91 says "error" with status 200. The customer may ask again straight away.
    answer = () => Response.json({ type: 'error', message: 'Template not approved' });
    for (let i = 0; i < 2; i++) {
      const failed = await t.agent().post(`${V1}/auth/otp/request`).send({ phone: '9000000044' }).expect(503);
      expect((failed.body as { error: { code: string } }).error.code).toBe('SMS_FAILED');
    }
  });
});
