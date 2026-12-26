import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeMsg91, WIDGET } from './fake-msg91.js';
import { startApp } from './helpers.js';

const V1 = '/api/v1';
const PHONE = '+919000000061';
const msg91 = createFakeMsg91((input) => Promise.reject(new Error(`unexpected call to ${JSON.stringify(input)}`)));
const real = globalThis.fetch;

let logged: string[] = [];
const listen = () => {
  for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((message: unknown) => void logged.push(String(message)));
};
let t: Awaited<ReturnType<typeof startApp>>;
const start = async (env: Record<string, string> = {}) => {
  const app = await startApp({ ...WIDGET, ...env });
  vi.restoreAllMocks(); // helpers.ts keeps codes back from the real sender.
  listen();
  return app;
};
beforeAll(async () => {
  globalThis.fetch = msg91.fetch;
  t = await start();
});
beforeEach(async () => {
  msg91.reset();
  logged = [];
  await t.reset();
  listen();
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await t.reset();
  await t.app.close();
  globalThis.fetch = real;
});

const ask = (phone = PHONE, app = t) => app.agent().post(`${V1}/auth/otp/request`).send({ phone });
const enter = (code: string, phone = PHONE, agent = t.agent()) => agent.post(`${V1}/auth/otp/verify`).send({ phone, code });
const code = (phone = PHONE) => msg91.sms.get(phone.slice(1))!;
const problem = (res: { body: unknown }) => (res.body as { error: { code: string } }).error.code;
const paths = () => msg91.calls.map((c) => c.path);
const sessions = () => t.prisma.session.count();
const methods = async (app: typeof t) => (await app.agent().get(`${V1}/auth/methods`).expect(200)).body as object;

describe('signing in', () => {
  it('makes the account the first time, and finds the same one after that', async () => {
    const res = await ask('90000 00061').expect(200);
    expect(res.body).toEqual({ channel: 'SMS', expiresInSeconds: 300, resendAfterSeconds: 60 });
    expect(msg91.calls.at(-1)).toEqual({ path: 'sendOtp', body: { widgetId: 'widget-1', tokenAuth: WIDGET.MSG91_WIDGET_TOKEN, identifier: '919000000061' } });
    const customer = t.agent();
    await enter(code(), PHONE, customer).expect(204);
    expect((await customer.get(`${V1}/auth/session`).expect(200)).body).toMatchObject({ user: { role: 'CUSTOMER', phone: PHONE } });
    const first = await t.prisma.user.findUniqueOrThrow({ where: { phone: PHONE } });
    expect(first.phoneVerifiedAt).not.toBeNull();

    await t.prisma.otpVerification.deleteMany(); // No minute to wait.
    await ask().expect(200);
    await enter(code()).expect(204);
    expect(await t.prisma.user.findMany({ select: { id: true } })).toEqual([{ id: first.id }]);
  });

  it('asks MSG91 with the secret key whose code it was, and shows the browser nothing of it', async () => {
    const sent = await ask().expect(200);
    const [row] = await t.prisma.otpVerification.findMany();
    const entered = await enter(code()).expect(204);
    expect(paths().slice(-3)).toEqual(['sendOtp', 'verifyOtp', 'verifyAccessToken']);
    const reference = row!.codeHash.replace('msg91:', '');
    const seen = sent.text + entered.text + logged.join();
    for (const secret of [WIDGET.MSG91_AUTH_KEY, WIDGET.MSG91_WIDGET_TOKEN, reference, 'eyJ0eXAi', code()]) expect(seen).not.toContain(secret);
  });

  it('refuses staff numbers', async () => {
    await t.prisma.user.create({ data: { phone: PHONE, email: 'staff@example.com', passwordHash: 'x', role: 'STAFF' } });
    await ask().expect(200);
    await enter(code()).expect(403);
    expect(await sessions()).toBe(0);
  });

  it('refuses numbers that are none, before MSG91 hears of them', async () => {
    const before = msg91.calls.length;
    for (const phone of ['12345', '1234567890', '+14155550100', 'me@example.com']) await ask(phone).expect(400);
    expect(msg91.calls).toHaveLength(before);
  });
});

describe('what cannot sign in', () => {
  it('a wrong code, a used code, or a code that was sent to somebody else', async () => {
    expect(problem(await enter('123456').expect(400))).toBe('CODE_INVALID'); // None was asked for.
    await ask().expect(200);
    await ask('+919000000062').expect(200);
    expect(problem(await enter('000000').expect(400))).toBe('CODE_INVALID');
    expect(problem(await enter(code('+919000000062')).expect(400))).toBe('CODE_INVALID');
    await enter(code()).expect(204);
    expect(problem(await enter(code()).expect(400))).toBe('CODE_INVALID');
    expect(await sessions()).toBe(1);
  });

  it('a browser that says MSG91 has verified it', async () => {
    await ask().expect(200);
    const claims = { phone: PHONE, 'access-token': 'eyJ0eXAi.forged', verified: true, type: 'success' };
    await t.agent().post(`${V1}/auth/otp/verify`).send(claims).expect(400);
    await t.agent().post(`${V1}/auth/otp/verify`).send({ ...claims, code: '000000' }).expect(400);
    expect(await sessions()).toBe(0);
  });

  it('a proof for another number, or one that MSG91 does not confirm', async () => {
    const answers = [
      () => Response.json({ type: 'success', message: '919000000099' }),
      () => Response.json({ type: 'success' }),
      () => Response.json({ type: 'error', code: 701, message: 'invalid access-token' }),
      () => Response.json({ type: 'error', code: 702, message: 'access-token already verified' }),
    ];
    for (const answer of answers) {
      await t.prisma.otpVerification.deleteMany();
      await ask().expect(200);
      msg91.instead = (path) => (path === 'verifyAccessToken' ? answer() : undefined);
      expect(problem(await enter(code()).expect(400))).toBe('CODE_INVALID');
      msg91.instead = () => undefined;
    }
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('two people at once with the same code', async () => {
    await ask().expect(200);
    const results = await Promise.all([enter(code()), enter(code()), enter(code())]);
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
  });

  it('guesses: five, then MSG91 is not even asked', async () => {
    await ask().expect(200);
    for (let i = 0; i < 5; i++) await enter('000000').expect(400);
    const before = msg91.calls.length;
    expect(problem(await enter(code()).expect(400))).toBe('TOO_MANY_TRIES');
    expect(msg91.calls).toHaveLength(before);
  });

  it('a code that has expired, here or at MSG91', async () => {
    await ask().expect(200);
    msg91.instead = () => Response.json({ type: 'error', code: 706, message: 'OTP expired' });
    expect(problem(await enter(code()).expect(400))).toBe('CODE_EXPIRED');
    msg91.instead = () => undefined;
    await t.prisma.otpVerification.updateMany({ data: { expiresAt: new Date(0) } });
    expect(problem(await enter(code()).expect(400))).toBe('CODE_EXPIRED');
  });
});

describe('limits and trouble', () => {
  it('sends one code a minute and five an hour to a number', async () => {
    await ask().expect(200);
    expect(problem(await ask().expect(429))).toBe('TOO_MANY_CODES');
    expect(paths().filter((p) => p === 'sendOtp')).toHaveLength(1);
    for (let i = 0; i < 4; i++) {
      await t.prisma.$executeRaw`UPDATE otp_verifications SET created_at = created_at - interval '61 seconds'`;
      await ask().expect(200);
    }
    await t.prisma.$executeRaw`UPDATE otp_verifications SET created_at = created_at - interval '61 seconds'`;
    await ask().expect(429);
    expect(paths().filter((p) => p === 'sendOtp')).toHaveLength(5);
  });

  it('explains a code that did not go out', async () => {
    msg91.instead = (path) => (path === 'sendOtp' ? Response.json({ type: 'error', status: 'fail', message: 'Invalid Email/Mobile', hasError: true }) : undefined);
    expect(problem(await ask().expect(400))).toBe('PHONE_REFUSED');
    msg91.instead = (path) => (path === 'sendOtp' ? Response.json({ type: 'error', message: 'No balance for 919000000062' }) : undefined);
    for (let i = 0; i < 2; i++) expect(problem(await ask('+919000000062').expect(503))).toBe('SMS_FAILED'); // May ask again at once.
    expect(logged.join()).toContain('No balance');
    expect(logged.join()).not.toContain('919000000062');
    msg91.instead = (path) => (path === 'sendOtp' ? new Response('<html>', { status: 502 }) : undefined);
    expect(problem(await ask('+919000000063').expect(503))).toBe('SMS_FAILED');
    await ask('+919000000063').expect(429); // It may have arrived.
  });

  it('lets nobody in while MSG91 cannot check, and the code still works afterwards', async () => {
    await ask().expect(200);
    for (const answer of [() => new Response('', { status: 500 }), () => Response.json({ type: 'error', code: '401', message: 'AuthenticationFailure' }), () => Response.json({ odd: true })]) {
      msg91.instead = answer;
      expect(problem(await enter(code()).expect(503))).toBe('CODE_NOT_CHECKED');
    }
    msg91.instead = () => undefined;
    await enter(code()).expect(204);
  });
});

describe('whether customers are offered it', () => {
  /** For what an app remembers about MSG91. */
  const offered = async (env: Record<string, string> = {}) => {
    const app = await start(env);
    try {
      return { ...(await methods(app)), status: (await ask(PHONE, app)).status };
    } finally {
      await app.app.close();
    }
  };

  it('only when MSG91 accepts the token and the key', async () => {
    expect(await offered()).toEqual({ sms: true, whatsapp: false, google: false, status: 200 });
    for (const [key, text] of [['MSG91_WIDGET_TOKEN', 'MSG91_WIDGET_TOKEN is not accepted'], ['MSG91_AUTH_KEY', 'IP security']]) {
      logged = [];
      expect(await offered({ [key!]: 'wrong-value' })).toMatchObject({ sms: false, status: 503 });
      expect(logged.join()).toContain(text);
      expect(logged.join()).not.toContain('wrong-value');
    }
  });

  it('only when the widget is set up for it', async () => {
    const wrong: [Record<string, unknown>, string][] = [
      [{ otpLength: 4 }, 'must be 6'],
      [{ captchaValidations: 1 }, 'captcha'],
      [{ invisible: 1 }, 'invisible'],
      [{ status: { value: '0' } }, 'disabled'],
      [{ processType: { value: '3' } }, 'email only'],
      [{ verificationType: '2' }, 'link'],
    ];
    for (const [change, text] of wrong) {
      msg91.reset();
      logged = [];
      Object.assign(msg91.widget, change);
      expect(await offered()).toMatchObject({ sms: false, status: 503 });
      expect(logged.join()).toContain(text);
    }
  });
});
