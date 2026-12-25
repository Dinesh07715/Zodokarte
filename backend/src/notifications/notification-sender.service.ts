import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { BackgroundJob } from '../common/background-job.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Channels, type Message } from './channels.js';
import { ProviderRefusal } from './provider-refusal.js';

const BATCH = 50;
/** Longer than any request may take: until then no other instance picks the message up. */
const LEASE_MINUTES = 5;
/** Minutes to wait after each failed attempt. After the last one we give up. */
const WAITS = [1, 5, 30, 120];

@Injectable()
export class NotificationSender implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationSender.name);
  private readonly job = new BackgroundJob(this.logger, 10, () => this.run());

  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: Channels,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV !== 'test') this.job.start();
  }
  onApplicationShutdown(): void {
    this.job.stop();
  }

  async run(): Promise<void> {
    const waiting = await this.prisma.notification.findMany({ where: { status: 'QUEUED', nextAttemptAt: { lte: new Date() } }, orderBy: { nextAttemptAt: 'asc' }, take: BATCH });
    for (const { id, nextAttemptAt, attempts, channel, recipient, payload } of waiting) {
      const lease = await this.prisma.notification.updateMany({ where: { id, status: 'QUEUED', nextAttemptAt }, data: { attempts: { increment: 1 }, nextAttemptAt: inMinutes(LEASE_MINUTES) } });
      if (lease.count === 0) continue;
      try {
        const providerMessageId = await this.channels.send(channel, id, recipient, payload as unknown as Message);
        await this.prisma.notification.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), providerMessageId, error: null } });
      } catch (error) {
        const message = (error instanceof Error ? error.message : 'unknown error').slice(0, 500);
        const wait = error instanceof ProviderRefusal ? undefined : WAITS[attempts];
        this.logger.error(`${channel} notification ${id} was not sent: ${message}`);
        await this.prisma.notification.update({ where: { id }, data: wait ? { error: message, nextAttemptAt: inMinutes(wait) } : { error: message, status: 'FAILED' } });
      }
    }
  }
}

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
