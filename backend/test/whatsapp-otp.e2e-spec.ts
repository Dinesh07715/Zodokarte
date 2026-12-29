import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDemoData } from '../prisma/demo-data.js';
import { PhoneAccountsService } from '../src/auth/phone-accounts.service.js';
import { createFakeGoogle, FAKE_CLIENT, fakeCode } from './fake-google.js';
import { startApp, type Agent } from './helpers.js';

const V1 = '/api/v1';
const PHONE = '+919000000051';
const TOKEN = 'meta-secret-token';
const ENV = {
  ...FAKE_CLIENT,
  SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'msg91-key', MSG91_OTP_TEMPLATE_ID: 'sms-template', // Connected, and still never used for codes.
  OTP_PROVIDER: 'whatsapp', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_BUSINESS_ACCOUNT_ID: '222', WHATSAPP_ACCESS_TOKEN: TOKEN, WHATSAPP_OTP_TEMPLATE_NAME: 'login_code', WHATSAPP_API_VERSION: 'v25.0',
};

interface Sent { to: string; type: string; template: { name: string; language: { code: string }; components: { type: string; sub_type?: string; index?: string; parameters: { type: string; text: string }[] }[] } }
/** Meta in its documented shapes. Everything else than Google is an unexpected call. */
const approved = { name: 'login_code', language: 'en', status: 'APPROVED', category: 'AUTHENTICATION', components: [{ type: 'BODY' }, { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Copy code' }] }] };
const refusal = (code: number, status = 400, message = 'Refused') => () => Response.json({ error: { message: `(#${code}) ${message}`, type: 'OAuthException', code } }, { status });
let templates: () => Response;
let messages: () => Response | Promise<Response>;
let numbers: string[];
let sent: Sent[];
let checks: number;
let logged: string[];
let google: typeof fetch;

const answer: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== 'https://graph.facebook.com') return google(input, init);
  if (new Headers(init?.headers).get('Authorization') !== `Bearer ${TOKEN}` || url.href.includes(TOKEN)) throw new Error('the token belongs in the header');
  if (url.pathname === '/v25.0/222/message_templates') {
    checks++;
    return templates();
  }
  if (url.pathname === '/v25.0/222/phone_numbers') return Response.json({ data: numbers.map((id) => ({ id })) });
  if (url.pathname !== '/v25.0/111/messages') throw new Error(`unexpected call to ${url.pathname}`);
  sent.push(JSON.parse(init!.body as string) as Sent);
  return messages();
};

/** Also for messages that Nest would only have shown on screen. */
const listen = () => {
  for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((message: unknown) => void logged.push(String(message)));
};

let t: Awaited<ReturnType<typeof startApp>>;
const start = async (env: Record<string, string> = {}) => {
  const app = await startApp({ ...ENV, ...env });
  vi.restoreAllMocks(); // helpers.ts keeps codes back from the real sender.
  vi.stubGlobal('fetch', answer);
  listen();
  return app;
};
beforeAll(async () => {
  google = await createFakeGoogle((input) => Promise.reject(new Error(`unexpected call to ${JSON.stringify(input)}`)));
  reset();
  vi.stubGlobal('fetch', answer);
  t = await start();
});
function reset() {
  templates = () => Response.json({ data: [approved] });
  messages = () => Response.json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.1' }] });
  numbers = ['111'];
  sent = [];
  checks = 0;
  logged = [];
}
beforeEach(async () => {
  reset();
  await t.reset();
  listen();
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await t.reset();
  await t.app.close();
  vi.unstubAllGlobals();
});

const ask = (phone = PHONE, app = t) => app.agent().post(`${V1}/auth/otp/request`).send({ phone });
const enter = (code: string, phone = PHONE) => t.agent().post(`${V1}/auth/otp/verify`).send({ phone, code });
const lastCode = () => sent.at(-1)!.template.components[0]!.parameters[0]!.text;
const other = (code: string) => (code === '000000' ? '111111' : '000000');
const problem = (res: { body: unknown }) => (res.body as { error: { code: string } }).error.code;
const age = (seconds: number) =>
  t.prisma.$executeRaw`UPDATE otp_verifications SET created_at = created_at - make_interval(secs => ${seconds}), expires_at = expires_at - make_interval(secs => ${seconds})`;
const methods = async (app = t) => (await app.agent().get(`${V1}/auth/methods`).expect(200)).body as object;

/** For what an app remembers about Meta. */
const withApp = async (check: (app: Awaited<ReturnType<typeof startApp>>) => Promise<void>, env = {}) => {
  const app = await start(env);
  try {
    await check(app);
  } finally {
    await app.app.close();
  }
};

describe('sending a code', () => {
  it('uses the approved template, with the code in the text and in the copy button', async () => {
    const res = await ask('90000 00051').expect(200);
    expect(res.body).toEqual({ channel: 'WHATSAPP', expiresInSeconds: 300, resendAfterSeconds: 60 });
    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(sent).toEqual([
      {
        messaging_product: 'whatsapp', recipient_type: 'individual', to: '919000000051', type: 'template',
        template: {
          name: 'login_code', language: { code: 'en' },
          components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }],
        },
      },
    ]);
    // The code is nowhere but in the message.
    const [row] = await t.prisma.otpVerification.findMany();
    expect(row!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(res.text + JSON.stringify(row) + logged.join()).not.toMatch(new RegExp(`\\b${code}\\b`));
    expect(res.text + logged.join()).not.toContain(TOKEN);
  });

  it('makes a new code each time', async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 8; i++) {
      await ask(`900000006${i}`).expect(200);
      codes.add(lastCode());
    }
    expect(codes.size).toBeGreaterThan(5);
  });

  it('refuses numbers that are not Indian mobiles without asking Meta', async () => {
    for (const phone of ['12345', '+14155550100', '5000000051', '']) await ask(phone).expect(400);
    expect(sent).toEqual([]);
  });
});

describe('entering a code', () => {
  it('signs in once, and the next time finds the same customer', async () => {
    await ask().expect(200);
    const code = lastCode();
    const res = await enter(code).expect(200);
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Lax/);
    expect(problem(await enter(code).expect(400))).toBe('CODE_INVALID');
    await age(61);
    await ask().expect(200);
    await enter(lastCode()).expect(200);
    expect(await t.prisma.user.findMany()).toMatchObject([{ phone: PHONE, role: 'CUSTOMER' }]);
  });

  it('says what is wrong: the code, its age, or too many tries', async () => {
    await ask().expect(200);
    const code = lastCode();
    for (let i = 0; i < 5; i++) expect(problem(await enter(other(code)).expect(400))).toBe('CODE_INVALID');
    expect(problem(await enter(code).expect(400))).toBe('TOO_MANY_TRIES');
    await age(61);
    await ask().expect(200);
    await age(301);
    expect(problem(await enter(lastCode()).expect(400))).toBe('CODE_EXPIRED');
    expect(await t.prisma.session.count()).toBe(0);
  });

  it('does not accept a code for another number, nor open a staff account', async () => {
    await ask().expect(200);
    await enter(lastCode(), '+919000000052').expect(400);
    await t.prisma.user.create({ data: { role: 'ADMIN', email: 'owner@example.com', passwordHash: 'x', phone: PHONE } });
    await enter(lastCode()).expect(403);
    expect(await t.prisma.session.count()).toBe(0);
  });

  it('asks people to wait a minute, and allows five codes an hour', async () => {
    await ask().expect(200);
    expect(problem(await ask().expect(429))).toBe('TOO_MANY_CODES');
    for (let i = 0; i < 4; i++) {
      await age(61);
      await ask().expect(200);
    }
    await age(61);
    await ask().expect(429);
    expect(sent).toHaveLength(5);
  });
});

describe('when Meta does not send it', () => {
  it('tells the customer when the number has no WhatsApp, and counts the request', async () => {
    messages = refusal(131026, 400, 'Message undeliverable to 919000000051');
    expect(problem(await ask().expect(400))).toBe('NOT_ON_WHATSAPP');
    expect(problem(await ask().expect(429))).toBe('TOO_MANY_CODES');
    expect(logged.join()).toContain('131026');
    expect(logged.join()).not.toContain('9000000051');
  });

  it('slows down with Meta when there are too many messages', async () => {
    for (const [i, answer] of [refusal(131056), refusal(130429), refusal(1, 429)].entries()) {
      messages = answer;
      expect(problem(await ask(`900000007${i}`).expect(503))).toBe('WHATSAPP_BUSY');
      await ask(`900000007${i}`).expect(429);
    }
  });

  it('keeps a code that may still arrive', async () => {
    for (const [i, failure] of [() => Promise.reject(new Error('timeout')), () => new Response('Bad gateway', { status: 502 }), () => Response.json({})].entries()) {
      messages = failure;
      const phone = `900000008${i}`;
      expect(problem(await ask(phone).expect(503))).toBe('WHATSAPP_FAILED');
      await enter(lastCode(), phone).expect(200);
    }
  });

  it('checks its settings again after Meta refused them, and never turns to SMS', () =>
    withApp(async (app) => {
      expect(await methods(app)).toMatchObject({ whatsapp: true });
      messages = refusal(190, 401, 'Access token has expired');
      templates = refusal(190, 401);
      expect(problem(await ask(PHONE, app).expect(503))).toBe('WHATSAPP_FAILED');
      expect(await t.prisma.otpVerification.count()).toBe(0); // It must not use up the customer's limit.
      expect(await methods(app)).toEqual({ sms: false, whatsapp: false, google: true });
      expect(problem(await ask(PHONE, app).expect(503))).toBe('SIGN_IN_UNAVAILABLE');
      expect(sent).toHaveLength(1);
      expect(logged.join()).toContain('code 190');
      expect(logged.join()).not.toContain(TOKEN);
    }));
});

describe('being ready', () => {
  it('is what Meta says, asked once and remembered', () =>
    withApp(async (app) => {
      for (let i = 0; i < 3; i++) expect(await methods(app)).toEqual({ sms: false, whatsapp: true, google: true });
      expect(checks).toBe(1);
    }));

  it.each([
    ['still being reviewed', () => (templates = () => Response.json({ data: [{ ...approved, status: 'PENDING' }] }))],
    ['of another category', () => (templates = () => Response.json({ data: [{ ...approved, category: 'UTILITY' }] }))],
    ['without the button', () => (templates = () => Response.json({ data: [{ ...approved, components: [] }] }))],
    ['in another language', () => (templates = () => Response.json({ data: [{ ...approved, language: 'en_US' }] }))],
    ['only similar in name', () => (templates = () => Response.json({ data: [{ ...approved, name: 'login_code_old' }] }))],
    ['not found', () => (templates = () => Response.json({ data: [] }))],
    ['refused with the token', () => (templates = refusal(190, 401))],
    ['of another account than the number', () => (numbers = ['999'])],
    ['out of reach from the start', () => (templates = () => { throw new Error('offline'); })],
  ])('sends nothing with a template %s, and leaves Google alone', async (_, arrange) => {
    arrange();
    await withApp(async (app) => {
      expect(await methods(app)).toEqual({ sms: false, whatsapp: false, google: true });
      await ask(PHONE, app).expect(503);
      expect(sent).toEqual([]);
    });
  });

  it('is off until chosen, even with every value filled in', () =>
    withApp(async (app) => {
      expect(await methods(app)).toEqual({ sms: false, whatsapp: false, google: true });
      expect(checks).toBe(0);
    }, { OTP_PROVIDER: 'sms', SMS_PROVIDER: 'none' }));
});

describe('adding a number to a Google account', () => {
  async function withGoogle(sub: string) {
    const browser = t.agent();
    const url = new URL((await browser.get(`${V1}/auth/google/start`).expect(302)).headers.location!);
    const [state, nonce] = [url.searchParams.get('state')!, url.searchParams.get('nonce')!];
    await browser.get(`${V1}/auth/google/callback`).query({ state, code: fakeCode({ nonce, sub, email: `${sub}@example.com` }) }).expect(302);
    return browser;
  }
  const connect = async (browser: Agent, phone = PHONE) => {
    await ask(phone).expect(200);
    return browser.post(`${V1}/auth/otp/connect`).send({ phone, code: lastCode() });
  };
  const address = { name: 'Test', phone: PHONE, addressLine: '1 Test Street', city: 'Hyderabad', pincode: '500050' };

  it('makes both open the same account, with what is already in it', async () => {
    const browser = await withGoogle('google-1');
    await browser.post(`${V1}/account/addresses`).send(address).expect(201);
    await connect(browser).then((res) => expect(res.status).toBe(200));
    expect((await browser.get(`${V1}/account/profile`)).body).toMatchObject({ phone: PHONE, googleEmail: 'google-1@example.com' });
    await age(61);
    await ask().expect(200);
    const byPhone = t.agent();
    await byPhone.post(`${V1}/auth/otp/verify`).send({ phone: PHONE, code: lastCode() }).expect(200);
    expect((await byPhone.get(`${V1}/account/addresses`)).body).toHaveLength(1);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('needs the right code, and somebody signed in', async () => {
    const browser = await withGoogle('google-1');
    await ask().expect(200);
    expect((await browser.post(`${V1}/auth/otp/connect`).send({ phone: PHONE, code: other(lastCode()) })).status).toBe(400);
    await t.agent().post(`${V1}/auth/otp/connect`).send({ phone: PHONE, code: lastCode() }).expect(401);
    expect(await t.prisma.user.findMany()).toMatchObject([{ phone: null }]);
  });

  it('continues in the account the number already has, and takes the cart along', async () => {
    await loadDemoData(t.prisma);
    const [one, two] = await t.prisma.productVariant.findMany({ where: { sku: { in: ['sample-dry-mixture-250 g', 'sample-dry-mixture-500 g'] } } });
    const add = (browser: Agent, variantId: string, quantity: number) => browser.post(`${V1}/cart/items`).send({ variantId, quantity }).expect(200);
    await ask().expect(200);
    const before = t.agent();
    await before.post(`${V1}/auth/otp/verify`).send({ phone: PHONE, code: lastCode() }).expect(200);
    await before.post(`${V1}/account/addresses`).send(address).expect(201);
    await add(before, one!.id, 1);
    const { id } = await t.prisma.user.findUniqueOrThrow({ where: { phone: PHONE } });
    await age(61);

    const browser = await withGoogle('google-1');
    await add(browser, one!.id, 2);
    await add(browser, two!.id, 1);
    expect((await connect(browser)).status).toBe(200);
    expect(await t.prisma.user.findMany()).toMatchObject([{ id, phone: PHONE, googleSubject: 'google-1', googleEmail: 'google-1@example.com' }]);
    // The same browser is still signed in, now to the account with the history.
    expect((await browser.get(`${V1}/account/addresses`).expect(200)).body).toHaveLength(1);
    const { items } = (await browser.get(`${V1}/cart`).expect(200)).body as { items: { variantId: string; quantity: number }[] };
    expect(Object.fromEntries(items.map((i) => [i.variantId, i.quantity]))).toEqual({ [one!.id]: 3, [two!.id]: 1 });
    // And Google opens it from now on.
    expect((await (await withGoogle('google-1')).get(`${V1}/account/addresses`).expect(200)).body).toHaveLength(1);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('takes the number from an account that was never used, and signs in to one that was, without joining two that were', async () => {
    await ask().expect(200);
    await enter(lastCode()).expect(200);
    await age(61);
    const browser = await withGoogle('google-1');
    expect((await connect(browser)).status).toBe(200);
    expect(await t.prisma.user.count()).toBe(1);

    await ask('9000000055').expect(200);
    const used = t.agent();
    await used.post(`${V1}/auth/otp/verify`).send({ phone: '9000000055', code: lastCode() }).expect(200);
    await used.post(`${V1}/account/addresses`).send(address).expect(201);
    await age(61);
    const second = await withGoogle('google-2');
    await second.post(`${V1}/account/addresses`).send(address).expect(201);
    const switched = await connect(second, '9000000055');
    expect([switched.status, switched.body]).toEqual([200, { account: 'OTHER' }]);
    expect((await second.get(`${V1}/account/profile`)).body).toMatchObject({ phone: '+919000000055', googleEmail: null });
    expect((await used.get(`${V1}/account/addresses`)).body).toHaveLength(1);
    // Google still opens its own account, with what is in it.
    expect((await (await withGoogle('google-2')).get(`${V1}/account/addresses`)).body).toHaveLength(1);
    // The same with a number that has another Google account. A suspended one stays shut.
    const third = await withGoogle('google-3');
    await age(61);
    expect((await connect(third)).body).toEqual({ account: 'OTHER' });
    expect((await third.get(`${V1}/account/profile`)).body).toMatchObject({ phone: PHONE, googleEmail: 'google-1@example.com' });
    await third.post(`${V1}/auth/logout`).expect(204);
    const fourth = await withGoogle('google-3');
    await t.prisma.user.update({ where: { phone: '+919000000055' }, data: { status: 'SUSPENDED' } });
    await age(61);
    expect(problem(await connect(fourth, '9000000055'))).toBe('PHONE_IN_USE');
    // Nor a second number for the same account, nor one of staff.
    expect(problem(await connect(browser, '9000000056'))).toBe('PHONE_SET');
    await t.prisma.user.create({ data: { role: 'ADMIN', email: 'owner@example.com', passwordHash: 'x', phone: '+919000000057' } });
    expect(problem(await connect(fourth, '9000000057'))).toBe('PHONE_IN_USE');
  });

  it('gives the number to one account when two ask at once', async () => {
    await ask().expect(200);
    await enter(lastCode()).expect(200); // An unused account that both would replace.
    const phones = t.app.get(PhoneAccountsService);
    await Promise.all([withGoogle('google-1'), withGoogle('google-2')]);
    const both = await t.prisma.user.findMany({ where: { googleSubject: { not: null } } });
    const results = await Promise.allSettled(both.map(({ id }) => phones.connect(id, PHONE)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason).toMatchObject({ status: 409 });
    expect(await t.prisma.user.count({ where: { phone: PHONE } })).toBe(1);
  });

  it('never joins accounts because their email addresses are equal', async () => {
    await ask().expect(200);
    const byPhone = t.agent();
    await byPhone.post(`${V1}/auth/otp/verify`).send({ phone: PHONE, code: lastCode() }).expect(200);
    await byPhone.put(`${V1}/account/profile`).send({ name: 'Test', email: 'google-1@example.com' }).expect(200);
    await withGoogle('google-1');
    expect(await t.prisma.user.count()).toBe(2);
  });
});
