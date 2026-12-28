import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OtpSender } from '../src/auth/otp-sender.js';
import { hashPassword } from '../src/auth/password.js';
import { normalizeIndianMobile } from '../src/common/validators.js';
import type { UserRole } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export const ORIGIN = 'http://localhost:3000';
export const STAFF_PASSWORD = 'correct horse battery';
export type Agent = ReturnType<typeof request.agent>;

/** `env`: variables that differ from test/env.ts, for this one app. */
export async function startApp(env: Record<string, string> = {}) {
  const before = { ...process.env };
  Object.assign(process.env, env);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  process.env = before;
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);

  /** Codes by phone number, in place of a text message. */
  const codes = new Map<string, string>();
  vi.spyOn(app.get(OtpSender), 'send').mockImplementation((phone, code) => {
    codes.set(phone, code);
    return Promise.resolve('DEVELOPMENT_LOG');
  });

  const agent = (): Agent => request.agent(app.getHttpServer()).set('Origin', ORIGIN);
  return {
    app,
    prisma,
    codes,
    agent,
    async signInCustomer(phone: string) {
      const customer = agent();
      await customer.post('/api/v1/auth/otp/request').send({ phone }).expect(200);
      await customer.post('/api/v1/auth/otp/verify').send({ phone, code: codes.get(normalizeIndianMobile(phone)) }).expect(204);
      return customer;
    },
    async signInStaff(role: UserRole) {
      const email = `${role.toLowerCase()}@example.com`;
      await prisma.user.upsert({ where: { email }, create: { email, role, passwordHash: await hashPassword(STAFF_PASSWORD) }, update: {} });
      const staff = agent();
      await staff.post('/api/v1/auth/staff/login').send({ email, password: STAFF_PASSWORD }).expect(204);
      return staff;
    },
    async reset() {
      await prisma.callbackRequest.deleteMany();
      await prisma.notification.deleteMany();
      await prisma.notificationTemplate.deleteMany();
      await prisma.webhookEvent.deleteMany();
      await prisma.paymentTransaction.deleteMany();
      await prisma.payment.deleteMany();
      await prisma.bookingNote.deleteMany();
      await prisma.booking.deleteMany();
      await prisma.bookingAvailability.deleteMany();
      await prisma.snackOrder.deleteMany();
      await prisma.cart.deleteMany();
      const samples = { slug: { startsWith: 'sample-' } };
      await prisma.productVariant.deleteMany({ where: { product: samples } });
      await prisma.product.deleteMany({ where: samples });
      await prisma.deliveryPincode.deleteMany();
      await prisma.deliveryZone.updateMany({ data: { baseCharge: null, perKmCharge: 0, freeAboveAmount: null, minOrderAmount: null, isActive: true } });
      await prisma.businessSetting.deleteMany({ where: { key: { in: ['catering.delivery', 'catering.earlierDelivery', 'snacks.delivery'] } } });
      await prisma.otpVerification.deleteMany();
      await prisma.auditLog.deleteMany();
      await prisma.user.deleteMany();
      await prisma.dailyMenu.deleteMany({ where: { note: 'test' } });
      await prisma.cateringMenu.deleteMany({ where: { OR: [{ slug: { startsWith: 'test-' } }, { slug: '_own' }] } });
      await prisma.dish.deleteMany({ where: { slug: { startsWith: 'test-' } } });
      await prisma.dishCategory.deleteMany({ where: { slug: { startsWith: 'test-' } } });
      await prisma.menuCategory.deleteMany({ where: { slug: { startsWith: 'test-' } } });
    },
  };
}
