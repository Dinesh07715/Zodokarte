import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeGoogle, FAKE_CLIENT, fakeCode, type FakeSignIn } from './fake-google.js';
import { ORIGIN, startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
const SITE = ORIGIN;
const NO_SMS = { ...FAKE_CLIENT, SMS_PROVIDER: 'none' };
let t: Awaited<ReturnType<typeof startApp>>;
const answerAsGoogle = vi.fn<typeof fetch>();
let fake: typeof fetch;

beforeAll(async () => {
  fake = await createFakeGoogle(() => Promise.reject(new Error('unexpected call')));
  answerAsGoogle.mockImplementation(fake);
  vi.stubGlobal('fetch', answerAsGoogle);
  t = await startApp(FAKE_CLIENT);
});
beforeEach(() => t.reset());
afterEach(() => answerAsGoogle.mockImplementation(fake));
afterAll(async () => {
  await t.reset();
  await t.app.close();
  vi.unstubAllGlobals();
});

const place = (res: { headers: Record<string, string> }) => res.headers.location ?? '';
async function start(browser: Agent, query = '') {
  const url = new URL(place(await browser.get(`${V1}/auth/google/start${query}`).expect(302)));
  return { url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')! };
}
const callback = async (browser: Agent, query: Record<string, string>) => place(await browser.get(`${V1}/auth/google/callback`).query(query).expect(302));
/** The whole way: to Google and back. */
async function signIn(browser: Agent, as: Partial<FakeSignIn> = {}, query = '?next=/catering/book') {
  const { state, nonce } = await start(browser, query);
  return callback(browser, { state, code: fakeCode({ nonce, ...as }) });
}
const session = async (browser: Agent) => ((await browser.get(`${V1}/auth/session`).expect(200)).body as { user: Record<string, unknown> | null }).user;
const refusedAs = (problem: string, next = '/catering/book') => `${SITE}/login?next=${encodeURIComponent(next)}&google=${problem}`;

describe('signing in with Google', () => {
  it('asks Google with PKCE, state and nonce, and keeps them out of reach of scripts', async () => {
    const res = await t.agent().get(`${V1}/auth/google/start`).expect(302);
    const url = new URL(place(res));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: FAKE_CLIENT.GOOGLE_CLIENT_ID, redirect_uri: `${SITE}/api/v1/auth/google/callback`, response_type: 'code', scope: 'openid email profile', code_challenge_method: 'S256',
    });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']?.[0]).toMatch(/^zk_google=.*HttpOnly.*SameSite=Lax/);
    expect(JSON.stringify(res.headers) + res.text).not.toContain(FAKE_CLIENT.GOOGLE_CLIENT_SECRET);
  });

  it('creates the customer, starts our own session and returns to the page', async () => {
    const browser = t.agent();
    expect(await signIn(browser)).toBe(`${SITE}/catering/book`);
    expect(await session(browser)).toEqual({ role: 'CUSTOMER', phone: null, name: 'Asha Rao', email: 'asha@example.com' });
    expect(await t.prisma.user.findFirstOrThrow()).toMatchObject({ role: 'CUSTOMER', email: null, googleSubject: 'google-1', googleEmail: 'asha@example.com' });
    expect(await t.prisma.session.count({ where: { revokedAt: null } })).toBe(1);
    await browser.get(`${V1}/bookings`).expect(200);
    await browser.get(`${V1}/admin/bookings`).expect(403);
    await browser.post(`${V1}/auth/logout`).expect(204);
    expect(await session(browser)).toBeNull();
  });

  it('finds the same customer again, even after their address changed', async () => {
    await signIn(t.agent());
    const again = t.agent();
    await signIn(again, { email: 'new@example.com' });
    expect(await t.prisma.user.count()).toBe(1);
    expect((await again.get(`${V1}/account/profile`)).body).toMatchObject({ googleEmail: 'new@example.com', email: 'asha@example.com' });
  });

  it('makes one account when two browsers sign in for the first time together', async () => {
    const places = await Promise.all(Array.from({ length: 4 }, () => signIn(t.agent())));
    expect(places).toEqual(Array(4).fill(`${SITE}/catering/book`));
    expect(await t.prisma.user.count()).toBe(1);
  });

  const now = Math.floor(Date.now() / 1000);
  it.each<[string, Partial<FakeSignIn>, string]>([
    ['a token signed by someone else', { signedBy: 'someone else' }, 'failed'],
    ['a token for another application', { audience: '2-other.apps.googleusercontent.com' }, 'failed'],
    ['a token issued to another application', { claims: { azp: '2-other.apps.googleusercontent.com' } }, 'failed'],
    ['a token from another issuer', { issuer: 'https://evil.example' }, 'failed'],
    ['an expired token', { issuedAt: now - 7200, expiresAt: now - 3600 }, 'failed'],
    ['a token that is too old to be this sign-in', { issuedAt: now - 1800 }, 'failed'],
    ['a token made for another sign-in', { nonce: 'another' }, 'failed'],
    ['a token without an address', { claims: { email: null } }, 'failed'],
    ['an address Google has not verified', { claims: { email_verified: false } }, 'unverified'],
    ['an address with no word on whether it is verified', { claims: { email_verified: null } }, 'failed'],
    ['"true" as text in place of a verified address', { claims: { email_verified: 'true' } }, 'failed'],
  ])('refuses %s', async (_name, as, problem) => {
    const browser = t.agent();
    expect(await signIn(browser, as)).toBe(refusedAs(problem));
    expect(await session(browser)).toBeNull();
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('refuses an answer that this browser did not ask for, a second use, and a code Google does not know', async () => {
    const attacker = await start(t.agent());
    const code = fakeCode({ nonce: attacker.nonce });
    expect(await callback(t.agent(), { state: attacker.state, code })).toBe(refusedAs('failed', '/my-bookings'));
    const victim = t.agent();
    await start(victim);
    expect(await callback(victim, { state: attacker.state, code })).toBe(refusedAs('failed', '/my-bookings'));

    const browser = t.agent();
    const { state, nonce } = await start(browser);
    expect(await callback(browser, { state, code: fakeCode({ nonce }) })).toBe(`${SITE}/my-bookings`);
    expect(await callback(browser, { state, code: fakeCode({ nonce }) })).toBe(refusedAs('failed', '/my-bookings'));
    const other = await start(t.agent().set('Cookie', ''));
    expect(other.state).not.toBe(state);

    const guess = t.agent();
    expect(await callback(guess, { state: (await start(guess)).state, code: 'unknown' })).toBe(refusedAs('failed', '/my-bookings'));
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('comes back to the sign-in page when the customer cancels or Google is out of reach', async () => {
    const browser = t.agent();
    expect(await callback(browser, { state: (await start(browser, '?next=/checkout')).state, error: 'access_denied' })).toBe(refusedAs('cancelled', '/checkout'));
    const { state, nonce } = await start(browser);
    answerAsGoogle.mockRejectedValue(new Error('down'));
    expect(await callback(browser, { state, code: fakeCode({ nonce }) })).toBe(refusedAs('failed', '/my-bookings'));
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)'])('never leads to another website: %s', async (next) => {
    expect(await signIn(t.agent(), {}, `?next=${encodeURIComponent(next)}`)).toBe(`${SITE}/my-bookings`);
  });

  it('keeps suspended customers out', async () => {
    await signIn(t.agent());
    await t.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
    const browser = t.agent();
    expect(await signIn(browser)).toBe(refusedAs('blocked'));
    expect(await session(browser)).toBeNull();
  });
});

describe('staff', () => {
  it('never get in with Google, even with the address of the owner', async () => {
    const owner = await t.signInStaff('SUPER_ADMIN');
    const browser = t.agent();
    await signIn(browser, { email: 'super_admin@example.com' });
    expect(await session(browser)).toMatchObject({ role: 'CUSTOMER' });
    await browser.get(`${V1}/admin/bookings`).expect(403);
    expect(await session(owner)).toMatchObject({ role: 'SUPER_ADMIN' });
    // Not connected from their own account either; the database refuses it too.
    expect(place(await owner.get(`${V1}/auth/google/start?connect=1`).expect(302))).toBe(refusedAs('failed', '/my-bookings'));
    await expect(t.prisma.user.updateMany({ where: { role: 'SUPER_ADMIN' }, data: { googleSubject: 'x', googleEmail: 'x@example.com' } })).rejects.toThrow();
  });
});

describe('connecting Google to an existing customer', () => {
  const PHONE = '+919000000071';
  const address = { name: 'Asha', phone: PHONE, addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' };
  const connect = (browser: Agent, as: Partial<FakeSignIn> = {}) => signIn(browser, as, '?connect=1');

  it('keeps the account and its history, and opens it with Google from then on', async () => {
    const customer = await t.signInCustomer(PHONE);
    await customer.put(`${V1}/account/profile`).send({ name: 'Asha', email: 'typed@example.com' }).expect(200);
    await customer.post(`${V1}/account/addresses`).send(address).expect(201);
    const { id } = await t.prisma.user.findFirstOrThrow();
    expect(await connect(customer)).toBe(`${SITE}/profile?google=connected`);
    expect(await connect(customer)).toBe(`${SITE}/profile?google=connected`);

    const later = t.agent();
    await signIn(later);
    expect(await t.prisma.user.findFirstOrThrow()).toMatchObject({ id, phone: PHONE });
    expect((await later.get(`${V1}/account/profile`)).body).toEqual({ name: 'Asha', email: 'typed@example.com', phone: PHONE, googleEmail: 'asha@example.com' });
    expect((await later.get(`${V1}/account/addresses`)).body).toHaveLength(1);
    // The mobile number still works as well.
    await t.prisma.otpVerification.deleteMany();
    expect(await session(await t.signInCustomer(PHONE))).toMatchObject({ phone: PHONE });
  });

  it('does not join accounts because of an address somebody typed', async () => {
    const other = await t.signInCustomer(PHONE);
    await other.put(`${V1}/account/profile`).send({ name: 'Somebody', email: 'asha@example.com' }).expect(200);
    await other.post(`${V1}/account/addresses`).send(address).expect(201);
    const browser = t.agent();
    await signIn(browser);
    expect(await session(browser)).toMatchObject({ phone: null });
    expect((await browser.get(`${V1}/account/addresses`)).body).toEqual([]);
    expect(await t.prisma.user.count()).toBe(2);
  });

  it('takes over a Google account that was opened first but never used, and no other', async () => {
    await signIn(t.agent());
    const customer = await t.signInCustomer(PHONE);
    expect(await connect(customer)).toBe(`${SITE}/profile?google=connected`);
    expect(await t.prisma.user.findMany()).toMatchObject([{ phone: PHONE, googleSubject: 'google-1' }]);

    const used = t.agent();
    await signIn(used, { sub: 'google-2' });
    await used.post(`${V1}/account/addresses`).send(address).expect(201);
    const second = await t.signInCustomer('+919000000072');
    expect(await connect(second, { sub: 'google-2' })).toBe(`${SITE}/profile?google=in_use`);
    expect(await connect(second, { sub: 'google-1' })).toBe(`${SITE}/profile?google=in_use`);
    // One Google account each: a second one is not swapped in, and the unused account it had stays.
    await signIn(t.agent(), { sub: 'google-3' });
    expect(await connect(customer, { sub: 'google-3' })).toBe(`${SITE}/profile?google=in_use`);
    expect(await t.prisma.user.count()).toBe(4);
  });

  it('connects only the customer who began it, while they are signed in', async () => {
    expect(place(await t.agent().get(`${V1}/auth/google/start?connect=1`).expect(302))).toContain('/login?');
    const customer = await t.signInCustomer(PHONE);
    const { state, nonce } = await start(customer, '?connect=1');
    await customer.post(`${V1}/auth/logout`).expect(204);
    expect(await callback(customer, { state, code: fakeCode({ nonce }) })).toBe(refusedAs('failed', '/my-bookings'));
    expect(await t.prisma.user.count({ where: { googleSubject: { not: null } } })).toBe(0);
  });
});

describe('whether booking can open', () => {
  type Status = { isBookingOpen: boolean; missingForBooking: string[]; missingForOrdering: string[] };
  const REST = { 'catering.maxBookingsPerSlot': 2, 'catering.maxGuestsPerSlot': 100, 'payments.advance': { type: 'PERCENTAGE', value: 25 }, 'payments.cancellationPolicy': 'Test policy', 'catering.lunchWindow': { start: '11:00', end: '14:00' } };

  async function withApp(env: Record<string, string>, run: (app: typeof t, admin: Agent) => Promise<void>) {
    const app = await startApp(env);
    const before = await app.prisma.businessSetting.findMany();
    try {
      await run(app, await app.signInStaff('ADMIN'));
    } finally {
      for (const { key, value } of before) await app.prisma.businessSetting.update({ where: { key }, data: { value: value ?? 'null' } });
      await app.prisma.businessSetting.deleteMany({ where: { key: { notIn: before.map((s) => s.key) } } });
      await app.app.close();
    }
  }
  const status = async (admin: Agent) => (await admin.get(`${V1}/admin/settings`).expect(200)).body as Status;
  const save = (admin: Agent, values: object) => admin.patch(`${V1}/admin/settings`).send({ values });

  it('Google alone is enough, once everything else is filled in too', async () => {
    await withApp(NO_SMS, async (app, admin) => {
      expect((await app.agent().get(`${V1}/auth/methods`)).body).toEqual({ sms: false, whatsapp: false, google: true });
      expect((await status(admin)).missingForBooking).not.toContain('customerSignIn');
      expect((await status(admin)).missingForOrdering).not.toContain('customerSignIn');
      await save(admin, { 'payments.cancellationPolicy': null, 'catering.onlineBookingEnabled': false }).expect(200);
      await save(admin, { 'catering.onlineBookingEnabled': true }).expect(400);
      expect((await app.agent().get(`${V1}/bookings/window`)).body).toMatchObject({ isOpen: false });
      expect((await save(admin, { ...REST, 'catering.onlineBookingEnabled': true }).expect(200)).body).toMatchObject({ isBookingOpen: true, missingForBooking: [] });
      expect((await app.agent().get(`${V1}/bookings/window`)).body).toMatchObject({ isOpen: true });
    });
  });

  it('credentials that Google refuses do not count', async () => {
    await withApp({ ...NO_SMS, GOOGLE_CLIENT_SECRET: 'wrong' }, async (app, admin) => {
      expect((await app.agent().get(`${V1}/auth/methods`)).body).toEqual({ sms: false, whatsapp: false, google: false });
      expect((await status(admin)).missingForBooking).toContain('customerSignIn');
      await save(admin, { ...REST, 'catering.onlineBookingEnabled': true }).expect(400);
      expect(place(await app.agent().get(`${V1}/auth/google/start?next=/checkout`).expect(302))).toBe(refusedAs('unavailable', '/checkout'));
    });
  });

  it('no answer from Google does not count, until it has once accepted them', async () => {
    answerAsGoogle.mockRejectedValue(new Error('down'));
    await withApp(NO_SMS, async (app) => {
      expect((await app.agent().get(`${V1}/auth/methods`)).body).toEqual({ sms: false, whatsapp: false, google: false });
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60_000 });
      try {
        answerAsGoogle.mockImplementation(fake);
        expect((await app.agent().get(`${V1}/auth/methods`)).body).toMatchObject({ google: true });
        vi.setSystemTime(Date.now() + 2 * 3_600_000);
        answerAsGoogle.mockRejectedValue(new Error('down'));
        for (let i = 0; i < 2; i++) expect((await app.agent().get(`${V1}/auth/methods`)).body).toMatchObject({ google: true });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('stays closed without Google and without SMS', async () => {
    await withApp({ SMS_PROVIDER: 'none' }, async (app, admin) => {
      expect((await status(admin)).missingForBooking).toContain('customerSignIn');
      expect(place(await app.agent().get(`${V1}/auth/google/start`).expect(302))).toBe('/login?next=%2Fmy-bookings&google=unavailable');
      await app.agent().get(`${V1}/auth/google/callback?state=x&code=y`).expect(302);
    });
  });
});
