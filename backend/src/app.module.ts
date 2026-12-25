import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AccountModule } from './account/account.module.js';
import { AdminModule } from './admin/admin.module.js';
import { GUESSABLE } from './auth/access.js';
import { AccessGuard } from './auth/access.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { OriginGuard } from './auth/origin.guard.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CallbacksModule } from './callbacks/callbacks.module.js';
import { CartModule } from './cart/cart.module.js';
import { CateringModule } from './catering/catering.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { createValidationPipe } from './common/validation.js';
import { ConfigModule, ENV } from './config/config.module.js';
import type { Env } from './config/env.js';
import { DeliveryModule } from './delivery/delivery.module.js';
import { HealthModule } from './health/health.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PlacesModule } from './places/places.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SnacksModule } from './snacks/snacks.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          genReqId: (_req, res) => {
            const id = randomUUID();
            res.setHeader('X-Request-Id', id);
            return id;
          },
          // Method, path and status only: headers carry sessions, queries can carry phone numbers.
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              path: req.url.split('?')[0],
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          autoLogging: { ignore: (req) => req.url?.includes('/health/') ?? false },
          transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
        },
      }),
    }),
    // Per route and API instance. Codes and accounts also have limits kept in the database.
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        errorMessage: 'Too many requests. Please wait a minute and try again.',
        throttlers: [
          { name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE },
          // With the usual 120 requests a minute: 10 guesses a minute.
          { name: 'guesses', ttl: 60_000, limit: Math.max(1, Math.round(env.RATE_LIMIT_PER_MINUTE / 12)), skipIf: (context) => !Reflect.getMetadata(GUESSABLE, context.getHandler()) },
        ],
      }),
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    SettingsModule,
    CateringModule,
    BookingsModule,
    CallbacksModule,
    NotificationsModule,
    AdminModule,
    SnacksModule,
    DeliveryModule,
    PlacesModule,
    CartModule,
    OrdersModule,
    PaymentsModule,
    AccountModule,
    ReviewsModule,
    ReportsModule,
    UploadsModule,
  ],
  providers: [
    // In this order: rate limit, cross-site check, then who may enter.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
