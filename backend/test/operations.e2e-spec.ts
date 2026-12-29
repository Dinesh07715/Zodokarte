import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Housekeeping } from '../src/health/housekeeping.service.js';
import { startApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(async () => {
  await t.reset();
  await t.app.close();
});

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);

describe('every route', () => {
  /** What visitors may reach without signing in. Adding a route here is a decision, so it is written down. */
  const OPEN = [
    /^get \/health\//,
    /^get \/(settings\/public|catering\/|snacks\/|delivery\/|reviews(\/|$)|bookings\/(window|availability)|payments\/status|auth\/(session|methods|google\/))/,
    /^post \/(auth\/(otp\/(request|verify)|staff\/login|logout)|bookings\/(quote|check|reach)|callbacks|webhooks\/)/,
    /^(get|post|put) \/(cart|places)/,
  ];

  it('refuses visitors unless it is listed as open, keeps customers out of the admin, and lets staff change nothing there', async () => {
    const docs = await t.agent().get('/docs-json').expect(200);
    const { paths } = docs.body as { paths: Record<string, Record<string, unknown>> };
    const customer = await t.signInCustomer('90000 00001');
    const staff = await t.signInStaff('STAFF');
    const wrong: string[] = [];
    let checked = 0;
    for (const [path, methods] of Object.entries(paths)) {
      const url = path.replace(/\{\w+\}/g, '00000000-0000-7000-8000-000000000000');
      for (const method of Object.keys(methods) as ('get' | 'post' | 'put' | 'patch' | 'delete')[]) {
        const name = `${method} ${path.replace('/api/v1', '')}`;
        const isOpen = OPEN.some((pattern) => pattern.test(name)) && name !== 'post /cart/reorder';
        const { status } = await t.agent()[method](url).send();
        if (isOpen ? status === 403 : status !== 401) wrong.push(`${name}: visitor got ${status}`);
        if (path.includes('/admin/') || path.includes('/staff/password')) {
          const asCustomer = await customer[method](url).send();
          if (asCustomer.status !== 403) wrong.push(`${name}: customer got ${asCustomer.status}`);
        }
        if (path.includes('/admin/') && method !== 'get') {
          const asStaff = await staff[method](url).send();
          if (asStaff.status !== 403) wrong.push(`${name}: staff got ${asStaff.status}`);
        }
        checked++;
      }
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(80);
  });
});

describe('housekeeping', () => {
  it('deletes old technical records and nothing that is still used', async () => {
    const customer = await t.signInCustomer('90000 00001');
    const { id: userId } = await t.prisma.user.findFirstOrThrow();
    const old = { userId, expiresAt: ago(24 * 31) };
    await t.prisma.session.createMany({ data: [{ ...old, tokenHash: 'expired-long-ago' }, { userId, tokenHash: 'expired-today', expiresAt: ago(1) }] });
    await t.prisma.otpVerification.create({ data: { phone: '+919000000002', codeHash: 'x', expiresAt: ago(25), createdAt: ago(25) } });
    await t.prisma.cart.createMany({
      data: [{ guestTokenHash: 'left' }, { guestTokenHash: 'recent' }, { userId }],
    });
    await t.prisma.$executeRaw`UPDATE carts SET updated_at = now() - interval '32 days' WHERE guest_token_hash = 'left' OR user_id IS NOT NULL`;

    await t.app.get(Housekeeping).run();

    expect((await t.prisma.session.findMany({ select: { tokenHash: true } })).map((s) => s.tokenHash)).not.toContain('expired-long-ago');
    expect(await t.prisma.session.count()).toBe(2);
    expect((await t.prisma.otpVerification.findMany()).map((o) => o.phone)).toEqual(['+919000000001']);
    const carts = await t.prisma.cart.findMany();
    expect(carts).toHaveLength(2);
    expect(carts.map((c) => c.guestTokenHash)).not.toContain('left');
    await customer.get('/api/v1/bookings').expect(200);
  });
});

describe('work monitor', () => {
  const check = () => t.agent().get('/api/v1/health/work');

  it('raises the alarm when messages or payment reports are stuck, without saying whose', async () => {
    await check().expect(200, { status: 'ok' });
    const message = { event: 'staff.callback', channel: 'EMAIL' as const, recipient: 'private@example.com', payload: {} };
    await t.prisma.notification.create({ data: { ...message, nextAttemptAt: ago(0.1) } });
    await check().expect(200);
    await t.prisma.notification.create({ data: { ...message, nextAttemptAt: ago(1) } });
    await t.prisma.webhookEvent.create({ data: { provider: 'RAZORPAY', eventId: 'e1', eventType: 'payment.captured', payload: {}, receivedAt: ago(1) } });
    const alarm = await check().expect(503);
    expect(alarm.body).toMatchObject({ error: { code: 'WORK_LATE', message: 'Waiting too long: messages, payment reports.' } });
    expect(alarm.text).not.toContain('private');
  });
});
