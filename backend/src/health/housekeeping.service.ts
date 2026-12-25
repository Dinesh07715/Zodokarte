import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { BackgroundJob } from '../common/background-job.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DAY = 24 * 3_600_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

/** Hourly: deletes technical records that have no use any more. Never touches bookings, orders, payments or the change log. */
@Injectable()
export class Housekeeping implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly job = new BackgroundJob(new Logger(Housekeeping.name), 3600, () => this.run());

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV !== 'test') this.job.start();
  }
  onApplicationShutdown(): void {
    this.job.stop();
  }

  async run(): Promise<void> {
    // The limits on codes and callbacks look back a day at most.
    await this.prisma.otpVerification.deleteMany({ where: { createdAt: { lt: daysAgo(1) } } });
    await this.prisma.callbackRequest.updateMany({ where: { ipAddress: { not: null }, createdAt: { lt: daysAgo(1) } }, data: { ipAddress: null } });
    // Ended sessions stay a month, in case a sign-in has to be looked into.
    await this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: daysAgo(30) } }, { revokedAt: { lt: daysAgo(30) } }] } });
    // The cookie that leads to a visitor's cart lasts 30 days.
    await this.prisma.cart.deleteMany({ where: { userId: null, updatedAt: { lt: daysAgo(31) } } });
  }
}
