import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminCallbackSummary } from '../src/callbacks/callbacks.dto.js';
import { addDays, businessDay } from '../src/common/business-time.js';
import { startApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startApp>>;
const V1 = '/api/v1';
const DATE = addDays(businessDay('Asia/Kolkata'), 2);

const set = (key: string, value: object | boolean | string) => t.prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const clear = async () => {
  await t.reset();
  await t.prisma.businessSetting.deleteMany({ where: { key: { in: ['business.hours', 'callbacks.enabled'] } } });
};
beforeAll(async () => {
  t = await startApp();
});
beforeEach(clear);
afterAll(async () => {
  await clear();
  await t.app.close();
});

const body = (overrides: object = {}) => ({ idempotencyKey: randomUUID(), name: 'Test Customer', phone: '90000 00041', reason: 'CATERING', date: DATE, time: '10:30', message: ' Wedding ', ...overrides });
const ask = (overrides: object = {}) => t.agent().post(`${V1}/callbacks`).send(body(overrides));
const code = (res: { body: unknown }) => (res.body as { error: { code: string } }).error.code;

describe('asking for a callback', () => {
  it('saves the request once, however often it is sent', async () => {
    const same = body();
    const answers = await Promise.all([1, 2, 3].map(() => t.agent().post(`${V1}/callbacks`).send(same).expect(201)));
    expect(answers[0]!.body).toEqual({ name: 'Test Customer', phone: '+919000000041', reason: 'CATERING', preferredAt: new Date(`${DATE}T10:30:00+05:30`).toISOString() });
    expect(await t.prisma.callbackRequest.findMany()).toMatchObject([{ status: 'NEW', message: 'Wedding' }]);
    expect(code(await ask().expect(409))).toBe('ALREADY_REQUESTED');
    await ask({ reason: 'SNACKS' }).expect(201);
  });

  it('checks every field, the hours and the trap for bots', async () => {
    for (const bad of [{ name: ' ' }, { phone: '123' }, { reason: 'LUNCH' }, { date: '2026-02-30' }, { time: '25:00' }, { message: 'x'.repeat(1001) }, { status: 'COMPLETED' }]) await ask(bad).expect(400);
    expect(code(await ask({ date: '2020-01-01' }).expect(400))).toBe('CALLBACK_TIME');
    expect(code(await ask({ website: 'https://spam.example' }).expect(400))).toBe('LOOKS_AUTOMATED');
    await set('business.hours', Array.from({ length: 7 }, () => ({ start: '09:00', end: '10:00' })));
    expect(code(await ask().expect(400))).toBe('CALLBACK_TIME');
    await ask({ time: '09:30' }).expect(201);
    await set('callbacks.enabled', false);
    expect(code(await ask({ time: '09:30', reason: 'OTHER' }).expect(409))).toBe('CALLBACKS_CLOSED');
    expect(await t.prisma.callbackRequest.count()).toBe(1);
  });

  it('limits requests per number and per visitor, even in parallel', async () => {
    for (const reason of ['CATERING', 'SNACKS', 'EXISTING_ORDER']) await ask({ reason }).expect(201);
    expect(code(await ask({ reason: 'OTHER' }).expect(429))).toBe('TOO_MANY_CALLBACKS');
    const more = await Promise.all(Array.from({ length: 12 }, (_, i) => ask({ phone: `90000001${10 + i}` })));
    expect(more.filter((r) => r.status === 201)).toHaveLength(7);
  });
});

describe('handling callbacks', () => {
  it('lets staff work through them with notes', async () => {
    await ask().expect(201);
    const staff = await t.signInStaff('ADMIN');
    const { callbacks } = (await staff.get(`${V1}/admin/callbacks?status=NEW&search=00041`).expect(200)).body as { callbacks: AdminCallbackSummary[] };
    expect(callbacks).toMatchObject([{ name: 'Test Customer', message: 'Wedding', status: 'NEW' }]);
    const path = `${V1}/admin/callbacks/${callbacks[0]!.id}`;
    await staff.post(`${path}/notes`).send({ body: 'No answer, try at 6' }).expect(200);
    await staff.post(`${path}/notes`).send({ body: ' ' }).expect(400);
    await staff.patch(path).send({ status: 'CONTACTED' }).expect(200);
    expect(code(await staff.patch(path).send({ status: 'NEW' }).expect(409))).toBe('STATUS_NOT_ALLOWED');
    const done = await staff.patch(path).send({ status: 'COMPLETED' }).expect(200);
    expect(done.body).toMatchObject({ status: 'COMPLETED', nextStatuses: ['CONTACTED'], notes: [{ body: 'No answer, try at 6', author: 'admin@example.com' }] });
    expect(JSON.stringify(done.body)).not.toMatch(/ipAddress/);
    expect(await t.prisma.auditLog.count({ where: { action: 'callback.status_changed' } })).toBe(2);
    await staff.get(`${V1}/admin/callbacks/${randomUUID()}`).expect(404);
    await staff.delete(path).expect(204);
    await staff.get(path).expect(404);
  });

  it('is closed to visitors and customers', async () => {
    const customer = await t.signInCustomer('9000000042');
    await t.agent().get(`${V1}/admin/callbacks`).expect(401);
    await customer.get(`${V1}/admin/callbacks`).expect(403);
  });
});

it('accepts contact numbers as people type them, and shows them ready to dial', async () => {
  const owner = await t.signInStaff('ADMIN');
  const before = (await t.agent().get(`${V1}/settings/public`)).body as Record<string, unknown>;
  const patch = (values: object) => owner.patch(`${V1}/admin/settings`).send({ values });
  await patch({ 'business.phone': '+91 (95532) 68-695' }).expect(200);
  expect((await t.agent().get(`${V1}/settings/public`)).body).toMatchObject({ 'business.phone': '+919553268695', 'callbacks.enabled': true, 'callbacks.daysAhead': 14, 'business.hours': null });
  await patch({ 'business.phone': 'call me' }).expect(400);
  await patch({ 'business.whatsapp': '9553268695' }).expect(400);
  await patch({ 'business.hours': [null, null, null, null, null, null, null] }).expect(400);
  await patch({ 'business.phone': before['business.phone'] }).expect(200);
});
