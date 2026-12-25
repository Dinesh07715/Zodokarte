import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const MINUTE = 60_000;
const LATE_MINUTES = 30;

/** Finds work that should have been done by now, which means that a background job has stopped or keeps failing. */
@Injectable()
export class WorkMonitor {
  constructor(private readonly prisma: PrismaService) {}

  async findLate(): Promise<string[]> {
    const late = new Date(Date.now() - LATE_MINUTES * MINUTE);
    const aDayAgo = new Date(Date.now() - 24 * 60 * MINUTE);
    const [messages, webhooks, payments] = await Promise.all([
      this.prisma.notification.count({ where: { status: 'QUEUED', nextAttemptAt: { lt: late } } }),
      // Older ones are not repeated by the provider any more; the payment itself was looked up meanwhile.
      this.prisma.webhookEvent.count({ where: { processedAt: null, receivedAt: { lt: late, gt: aDayAgo } } }),
      // Open online payments are looked up every ten minutes.
      this.prisma.payment.count({ where: { status: 'PENDING', provider: 'RAZORPAY', updatedAt: { lt: late }, createdAt: { gt: aDayAgo } } }),
    ]);
    return Object.entries({ messages, 'payment reports': webhooks, 'open payments': payments })
      .filter(([, count]) => count > 0)
      .map(([name]) => name);
  }
}
