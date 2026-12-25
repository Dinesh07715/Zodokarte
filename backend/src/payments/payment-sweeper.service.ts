import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { bookingInclude } from '../bookings/booking.mapper.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { BackgroundJob } from '../common/background-job.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { Payment } from '../generated/prisma/client.js';
import { orderInclude } from '../orders/order.mapper.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { GATEWAY, type PaymentGateway } from './gateway.js';
import { PaymentLedger } from './payment-ledger.service.js';
import { canPayOnline, minutesFromNow } from './payment-rules.js';
import { PaymentsService } from './payments.service.js';

const BATCH = 20;
const LATE = 'Not paid in time';
/** Banks may approve a payment up to three days later. */
const WATCH_DAYS = 3;

/** Every minute: catches what a lost webhook would have told us, and gives back dates and packs nobody paid for. */
@Injectable()
export class PaymentSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentSweeper.name);
  private readonly job = new BackgroundJob(this.logger, 60, () => this.run());

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
    private readonly ledger: PaymentLedger,
    private readonly bookings: BookingsService,
    private readonly orders: OrdersService,
    @Inject(GATEWAY) private readonly gateway: PaymentGateway | null,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV !== 'test') this.job.start();
  }
  onApplicationShutdown(): void {
    this.job.stop();
  }

  async run(): Promise<void> {
    await this.releaseUnpaid();
    await this.checkOpenPayments();
    await this.followRefunds();
  }

  private async releaseUnpaid(): Promise<void> {
    // While nobody can pay, nobody is late.
    if (!canPayOnline(await this.settings.getAll(), this.env)) return;
    const expired = { holdExpiresAt: { lt: new Date() } };
    const pending = { payments: { where: { status: 'PENDING' as const } } };
    const orders = await this.prisma.snackOrder.findMany({ where: { status: 'PLACED', ...expired }, include: pending, take: BATCH });
    for (const { id, payments } of orders) {
      await this.eachSafely(id, async () => {
        for (const payment of payments) await this.payments.sync(payment);
        await this.prisma.$transaction(async (tx) => {
          await this.ledger.lock(tx, { orderId: id, bookingId: null });
          const order = await tx.snackOrder.findFirst({ where: { id, status: 'PLACED', ...expired }, include: orderInclude });
          if (order) await this.orders.applyStatus(tx, order, 'CANCELLED', { changedById: null, note: LATE });
        });
      });
    }
    const bookings = await this.prisma.booking.findMany({ where: { status: 'AWAITING_PAYMENT', ...expired }, include: pending, take: BATCH });
    for (const { id, payments } of bookings) {
      await this.eachSafely(id, async () => {
        for (const payment of payments) await this.payments.sync(payment);
        await this.prisma.$transaction(async (tx) => {
          await this.ledger.lock(tx, { bookingId: id, orderId: null });
          const booking = await tx.booking.findFirst({ where: { id, status: 'AWAITING_PAYMENT', ...expired }, include: bookingInclude });
          if (booking) await this.bookings.applyStatus(tx, booking, 'CANCELLED', { changedById: null, reason: LATE });
        });
      });
    }
  }

  private async checkOpenPayments(): Promise<void> {
    const open = await this.prisma.payment.findMany({
      where: { status: 'PENDING', provider: this.gateway?.provider, updatedAt: { lt: minutesFromNow(-10) }, createdAt: { gt: minutesFromNow(-WATCH_DAYS * 24 * 60) } },
      orderBy: { updatedAt: 'asc' },
      take: BATCH,
    });
    for (const payment of open) if (await this.claim(payment)) await this.eachSafely(payment.id, () => this.payments.sync(payment));
  }

  private async followRefunds(): Promise<void> {
    const waiting = await this.prisma.paymentTransaction.findMany({
      where: { type: 'REFUND', status: 'PENDING', updatedAt: { lt: minutesFromNow(-10) }, payment: { provider: this.gateway?.provider } },
      orderBy: { updatedAt: 'asc' },
      take: BATCH,
    });
    for (const { id, updatedAt, providerRef } of waiting) {
      const { count } = await this.prisma.paymentTransaction.updateMany({ where: { id, updatedAt }, data: { updatedAt: new Date() } });
      if (count === 0) continue;
      await this.eachSafely(id, async () => {
        if (providerRef && this.gateway) await this.ledger.applyRefund(await this.gateway.findRefund(providerRef));
        else await this.ledger.sendRefund(id);
      });
    }
  }

  /** Only one instance gets each payment, and the others move on to the next. */
  private async claim({ id, updatedAt }: Payment): Promise<boolean> {
    return (await this.prisma.payment.updateMany({ where: { id, updatedAt }, data: { updatedAt: new Date() } })).count === 1;
  }

  /** One failure must not stop the rest; it is tried again in the next round. */
  private async eachSafely(id: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.error(`Sweep of ${id} failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }
}
