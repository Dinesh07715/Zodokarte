import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsInt, Min } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/auth/access.js';
import { configureApp } from '../src/app.setup.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

class ProbeDto {
  @IsInt() @Min(10) guestCount!: number;
}

/** Exercises the global pipe and filter without depending on a feature module. */
@Public()
@Controller('probe')
class ProbeController {
  @Post() create(@Body() dto: ProbeDto) {
    return dto;
  }
  @Get('crash') crash() {
    throw new Error('secret internal detail');
  }
}
@Controller('forgotten')
class ForgottenController {
  @Get() get() {
    return 'should never be reachable';
  }
}
@Module({ imports: [AppModule], controllers: [ProbeController, ForgottenController] })
class TestModule {}

let app: NestExpressApplication;
let prisma: PrismaService;
const api = () => request(app.getHttpServer());

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
});
afterAll(() => app.close());

describe('health', () => {
  it('reports live and ready', async () => {
    await api().get('/api/v1/health/live').expect(200, { status: 'ok' });
    await api().get('/api/v1/health/ready').expect(200, { status: 'ok' });
  });

  it('reports 503 without leaking details when the database is down', async () => {
    const spy = vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('password authentication failed'));
    const res = await api().get('/api/v1/health/ready').expect(503);
    expect(res.body).toMatchObject({ error: { code: 'DATABASE_UNAVAILABLE' } });
    expect(res.text).not.toContain('password');
    spy.mockRestore();
  });
});

describe('errors', () => {
  it('uses one shape, with a request id that matches the header', async () => {
    const res = await api().get('/api/v1/nope').expect(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) as string, requestId: res.headers['x-request-id'] },
    });
  });

  it('names invalid and unknown fields', async () => {
    const res = await api().post('/api/v1/probe').send({ guestCount: 3, totalAmount: 1 }).expect(400);
    const body = res.body as { error: { code: string; details: { field: string }[] } };
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.map((d) => d.field).sort()).toEqual(['guestCount', 'totalAmount']);
  });

  it('hides internal errors', async () => {
    const res = await api().get('/api/v1/probe/crash').expect(500);
    expect(res.body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
    expect(res.text).not.toContain('secret');
  });

  it('answers malformed and oversized bodies with a 4xx', async () => {
    const send = (body: string) => api().post('/api/v1/probe').set('Content-Type', 'application/json').send(body);
    expect((await send('{bad')).status).toBe(400);
    expect((await send(JSON.stringify({ x: 'a'.repeat(200_000) }))).status).toBe(413);
  });
});

describe('http security', () => {
  it('closes a route whose author forgot to say who may use it', () => api().get('/api/v1/forgotten').expect(401));

  it('allows only configured origins', async () => {
    const good = await api().get('/api/v1/health/live').set('Origin', 'http://localhost:3000');
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const bad = await api().get('/api/v1/health/live').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets security headers and hides the framework', async () => {
    const { headers } = await api().get('/api/v1/health/live');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();
  });
});

describe('public settings', () => {
  // Put back what the seed wrote: the other files rely on it, in whatever order they run.
  let seeded: { key: string; value: Prisma.InputJsonValue }[];
  beforeAll(async () => {
    seeded = (await prisma.businessSetting.findMany()).map(({ key, value }) => ({ key, value: value as Prisma.InputJsonValue }));
  });
  afterAll(async () => {
    await prisma.businessSetting.deleteMany();
    await prisma.businessSetting.createMany({ data: seeded });
  });
  beforeEach(() => prisma.businessSetting.deleteMany());
  const get = async () => (await api().get('/api/v1/settings/public').expect(200)).body as Record<string, unknown>;

  it('returns defaults, leaves unknown contact details null and omits private keys', async () => {
    const body = await get();
    expect(body).toMatchObject({ 'catering.minGuests': 10, 'catering.maxGuests': 2000, 'catering.startingPrice': 199, 'catering.advanceNoticeHours': 48, 'business.phone': null });
    expect(body).not.toHaveProperty(['catering.maxGuestsPerSlot']);
    expect(body).not.toHaveProperty(['business.kitchenLocation']);
  });

  it('prefers stored values and ignores invalid ones', async () => {
    await prisma.businessSetting.createMany({
      data: [
        { key: 'catering.minGuests', value: 20 },
        { key: 'catering.maxGuests', value: 'lots' },
      ],
    });
    expect(await get()).toMatchObject({ 'catering.minGuests': 20, 'catering.maxGuests': 2000 });
  });
});

it('serves the OpenAPI document', async () => {
  const res = await api().get('/docs-json').expect(200);
  expect((res.body as { paths: object }).paths).toHaveProperty(['/api/v1/settings/public']);
});
