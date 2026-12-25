import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, STAFF_PASSWORD, startApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.app.close());

const PHONE = '+919000000001';
const ask = (phone = PHONE) => t.agent().post('/api/v1/auth/otp/request').send({ phone });
const answer = (code: string | undefined, phone = PHONE) => t.agent().post('/api/v1/auth/otp/verify').send({ phone, code });
const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
/** Moves earlier requests back in time, past the one-minute wait. */
const age = (seconds: number) =>
  t.prisma.$executeRaw`UPDATE otp_verifications SET created_at = created_at - make_interval(secs => ${seconds}), expires_at = expires_at - make_interval(secs => ${seconds})`;

describe('customer sign-in', () => {
  it('signs in with the code, keeps the session, and signs out for good', async () => {
    const customer = await t.signInCustomer('90000 00001');
    expect((await customer.get('/api/v1/auth/session').expect(200)).body).toEqual({ user: { role: 'CUSTOMER', phone: PHONE, name: null, email: null } });
    const [session] = await t.prisma.session.findMany();
    await customer.post('/api/v1/auth/logout').expect(204);
    expect((await customer.get('/api/v1/auth/session')).body).toEqual({ user: null });
    expect(session?.revokedAt).toBeNull();
    expect(await t.prisma.session.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('never returns the code, and stores neither code nor session token', async () => {
    const asked = await ask().expect(200);
    const code = t.codes.get(PHONE)!;
    expect(asked.text).not.toContain(code);
    const verified = await answer(code).expect(204);
    const [cookie] = verified.headers['set-cookie'] as unknown as string[];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = /zk_session=([^;]+)/.exec(cookie!)![1]!;
    const stored = JSON.stringify([await t.prisma.otpVerification.findMany(), await t.prisma.session.findMany()]);
    expect(stored).not.toContain(token);
    expect(stored).not.toContain(`"${code}"`);
  });

  it('accepts a code once', async () => {
    await ask();
    const code = t.codes.get(PHONE);
    await answer(code).expect(204);
    await answer(code).expect(400);
  });

  it('accepts one of many simultaneous uses of a code', async () => {
    await ask();
    const code = t.codes.get(PHONE);
    const results = await Promise.all(Array.from({ length: 4 }, () => answer(code)));
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
  });

  it('refuses an expired code', async () => {
    await ask();
    await age(301);
    await answer(t.codes.get(PHONE)).expect(400);
  });

  it('stops accepting even the right code after five wrong ones, sent in parallel', async () => {
    await ask();
    const code = t.codes.get(PHONE)!;
    await Promise.all(Array.from({ length: 8 }, () => answer(wrong(code)).expect(400)));
    await answer(code).expect(400);
  });

  it('makes people wait before a new code, and a new code replaces the old', async () => {
    await ask().expect(200);
    const old = t.codes.get(PHONE)!;
    expect((await ask().expect(429)).body).toMatchObject({ error: { code: 'TOO_MANY_CODES' } });
    await age(61);
    await ask().expect(200);
    if (old !== t.codes.get(PHONE)) await answer(old).expect(400);
    await answer(t.codes.get(PHONE)).expect(204);
  });

  it('allows five codes an hour per number, also when asked in parallel', async () => {
    const burst = await Promise.all([ask(), ask(), ask()]);
    expect(burst.filter((r) => r.status === 200)).toHaveLength(1);
    for (let i = 0; i < 4; i++) {
      await age(61);
      await ask().expect(200);
    }
    await age(61);
    await ask().expect(429);
  });

  it('stops sending codes when all visitors together ask for too many', async () => {
    const small = await startApp({ OTP_MAX_PER_HOUR: '2' });
    const from = (phone: string) => small.agent().post('/api/v1/auth/otp/request').send({ phone });
    try {
      await from('9000000011').expect(200);
      await from('9000000012').expect(200);
      expect((await from('9000000013').expect(429)).body).toMatchObject({ error: { code: 'SIGN_IN_BUSY' } });
    } finally {
      await small.app.close();
    }
  });

  it('rejects numbers that are not Indian mobiles', () => ask('12345').expect(400));

  it('ends access at once when an account is suspended', async () => {
    const customer = await t.signInCustomer(PHONE);
    await t.prisma.user.update({ where: { phone: PHONE }, data: { status: 'SUSPENDED' } });
    await customer.get('/api/v1/bookings').expect(401);
    await age(61);
    await ask();
    await answer(t.codes.get(PHONE)).expect(403);
  });
});

describe('staff sign-in', () => {
  const login = (email: string, password: string) => t.agent().post('/api/v1/auth/staff/login').send({ email, password });

  it('signs in with a password, ignoring the case of the email', async () => {
    await t.signInStaff('ADMIN');
    await login('Admin@Example.com', STAFF_PASSWORD).expect(204);
  });

  it('says the same for a wrong password and an unknown address', async () => {
    await t.signInStaff('ADMIN');
    const [a, b] = await Promise.all([login('admin@example.com', 'wrong').expect(401), login('nobody@example.com', 'wrong').expect(401)]);
    const strip = (body: { error: Record<string, unknown> }) => ({ ...body.error, requestId: '' });
    expect(strip(a.body as never)).toEqual(strip(b.body as never));
  });

  it('locks the account after five failures', async () => {
    await t.signInStaff('ADMIN');
    for (let i = 0; i < 5; i++) await login('admin@example.com', 'wrong').expect(401);
    await login('admin@example.com', STAFF_PASSWORD).expect(401);
    await t.prisma.user.updateMany({ data: { lockedUntil: new Date(Date.now() - 1000) } });
    await login('admin@example.com', STAFF_PASSWORD).expect(204);
  });

  it('limits guesses per visitor across all accounts, and nothing else', async () => {
    const strict = await startApp({ RATE_LIMIT_PER_MINUTE: '60' });
    try {
      const guess = (i: number) => strict.agent().post('/api/v1/auth/staff/login').send({ email: `someone${i}@example.com`, password: 'wrong' });
      for (let i = 0; i < 5; i++) await guess(i).expect(401);
      expect((await guess(6).expect(429)).body).toMatchObject({ error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Please wait a minute and try again.' } });
      for (let i = 0; i < 10; i++) await strict.agent().get('/api/v1/auth/session').expect(200);
    } finally {
      await strict.app.close();
    }
  });

  it('never opens a staff account with a phone code', async () => {
    await t.signInStaff('ADMIN');
    await t.prisma.user.update({ where: { email: 'admin@example.com' }, data: { phone: PHONE } });
    await ask();
    await answer(t.codes.get(PHONE)).expect(403);
  });
});

describe('who may enter', () => {
  it('refuses writes that come from another website', async () => {
    const customer = await t.signInCustomer(PHONE);
    await customer.post('/api/v1/auth/logout').set('Origin', 'https://evil.example').expect(403);
    await customer.post('/api/v1/auth/logout').set('Origin', '').set('Sec-Fetch-Site', 'cross-site').expect(403);
    await customer.get('/api/v1/bookings').set('Origin', ORIGIN).expect(200);
  });

  it('keeps visitors and customers out of every admin route', async () => {
    const customer = await t.signInCustomer(PHONE);
    for (const path of ['bookings', 'settings', 'menus', 'availability?from=2030-01-01&days=1']) {
      await t.agent().get(`/api/v1/admin/${path}`).expect(401);
      await customer.get(`/api/v1/admin/${path}`).expect(403);
    }
  });

  it('lets staff handle bookings but not settings or prices', async () => {
    const staff = await t.signInStaff('STAFF');
    await staff.get('/api/v1/admin/bookings').expect(200);
    await staff.get('/api/v1/admin/availability?from=2030-01-01&days=1').expect(200);
    await staff.patch('/api/v1/admin/settings').send({ values: {} }).expect(403);
    await staff.get('/api/v1/admin/menus').expect(403);
    const limits = { isBlocked: true, isHoliday: false, maxBookings: null, maxGuests: null };
    await staff.put('/api/v1/admin/availability/2030-01-01/LUNCH').send(limits).expect(403);
  });
});
