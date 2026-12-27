import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { bookingInclude } from '../bookings/booking.mapper.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { money } from '../common/response.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Prisma, type Payment, type PaymentStatus } from '../generated/prisma/client.js';
import { orderInclude } from '../orders/order.mapper.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GATEWAY, GatewayRefusal, type Charge, type PaymentGateway, type RefundReport } from './gateway.js';
import { isPaidInFull } from './payment-rules.js';

type Tx = Prisma.TransactionClient;
type Target = Pick<Payment, 'bookingId' | 'orderId'>;
type Also = (tx: Tx, paymentId: string) => Promise<void>;
const ZERO = new Prisma.Decimal(0);

export interface OfflinePayment {
  /** Made by the browser, so that a repeated click records the money once. */
  id: string;
  reference: string;
  amount: string;
  method: string;
}

/**
 * The only code that writes payments. What is paid is always worked out again from the
 * recorded transactions, so reports may arrive twice, late or in the wrong order.
 * Everything about one booking or order happens one after the other: see `lock`.
 */
@Injectable()
export class PaymentLedger {
  private readonly logger = new Logger(PaymentLedger.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    @Inject(GATEWAY) private readonly gateway: PaymentGateway | null,
  ) {}

  /** Records what the provider said about one attempt. Only pass reports that are proven to come from the provider. */
  async applyCharge(charge: Charge): Promise<'APPLIED' | 'UNKNOWN'> {
    const asked = await this.prisma.payment.findUnique({ where: { providerOrderId: charge.orderRef } });
    if (!asked) return 'UNKNOWN';
    if (charge.status === 'PENDING') return 'APPLIED';

    const refundId = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, asked);
      const known = await tx.paymentTransaction.findUnique({ where: { providerRef: charge.ref } });
      if (known?.status === 'SUCCEEDED') return null;
      if (charge.status === 'SUCCEEDED' && !charge.amount.equals(asked.amount)) {
        throw new Error(`Payment ${asked.id} asked for ${money(asked.amount)}, but the provider reports ${money(charge.amount)}`);
      }
      const attempt = { status: charge.status, failureReason: charge.status === 'FAILED' ? charge.failure : null };
      let paymentId = asked.id;
      if (charge.status === 'SUCCEEDED' && (await tx.paymentTransaction.count({ where: { paymentId, type: 'CHARGE', status: 'SUCCEEDED' } })) > 0) {
        // Paid twice for the same request: the second payment is kept apart, to be sent back below.
        const { bookingId, orderId, purpose, provider, amount } = asked;
        paymentId = (await tx.payment.create({ data: { bookingId, orderId, purpose, provider, amount } })).id;
      }
      await tx.paymentTransaction.upsert({
        where: { providerRef: charge.ref },
        create: { paymentId, type: 'CHARGE', amount: charge.amount, providerRef: charge.ref, ...attempt },
        update: { paymentId, ...attempt },
      });
      if (charge.status === 'FAILED') return null;
      await tx.payment.update({ where: { id: paymentId }, data: { method: charge.method, paidAt: new Date() } });
      const { excess, isCancelled } = await this.settle(tx, asked);
      if (!isCancelled && excess.isZero()) {
        await this.tell(tx, asked, 'payment.received', charge.amount);
        await this.advance(tx, asked, null);
        return null;
      }
      // Too late, or more than was owed: the money goes back without anyone having to ask.
      const back = Prisma.Decimal.min(charge.amount, isCancelled ? charge.amount : excess);
      const reason = isCancelled ? 'Paid after cancellation' : 'Paid more than was due';
      const refund = await tx.paymentTransaction.create({ data: { paymentId, type: 'REFUND', status: 'PENDING', amount: back, reason } });
      await this.settle(tx, asked);
      return refund.id;
    });
    if (refundId) await this.sendRefund(refundId);
    return 'APPLIED';
  }

  /** Cash or a transfer that staff have received. */
  async recordOffline({ id, reference, amount, method }: OfflinePayment, staffId: string, also: Also): Promise<string> {
    const target = await this.findTarget(reference);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, target);
      if (await tx.payment.findUnique({ where: { id } })) return;
      const { status, total, paid, advance } = await this.read(tx, target);
      if (status === 'CANCELLED') throw new ConflictException({ code: 'CANCELLED', message: 'This has been cancelled, so no payment can be recorded.' });
      const received = new Prisma.Decimal(amount);
      const owed = total.sub(paid);
      if (received.lte(0) || received.gt(owed)) {
        throw new ConflictException({ code: 'AMOUNT_NOT_DUE', message: `Enter an amount up to ₹${money(owed)}, which is what is still to be paid.` });
      }
      if (target.orderId && !received.equals(owed)) {
        throw new ConflictException({ code: 'AMOUNT_NOT_DUE', message: `Snack orders are paid in full: ₹${money(owed)}.` });
      }
      const purpose = target.orderId ? 'ORDER_FULL' : paid.lt(advance) ? 'BOOKING_ADVANCE' : 'BOOKING_BALANCE';
      await tx.payment.create({
        data: {
          id, ...target, purpose, provider: 'OFFLINE', amount: received, method, paidAt: new Date(), recordedById: staffId,
          transactions: { create: { type: 'CHARGE', status: 'SUCCEEDED', amount: received } },
        },
      });
      await this.settle(tx, target);
      await this.tell(tx, target, 'payment.received', received);
      await this.advance(tx, target, staffId);
      await also(tx, id);
    });
    return id;
  }

  /** Staff decide how much goes back: the cancellation policy is text, so nothing here works it out. */
  async refund(paymentId: string, transactionId: string, amount: string, reason: string, also: Also): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'We could not find this payment.' });
    const isOffline = payment.provider === 'OFFLINE';
    if (!isOffline && payment.provider !== this.gateway?.provider) {
      throw new ConflictException({ code: 'PROVIDER_NOT_CONNECTED', message: 'The payment provider that took this payment is not connected.' });
    }
    const isNew = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, payment);
      if (await tx.paymentTransaction.findUnique({ where: { id: transactionId } })) return false;
      const { status, amount: received, refundedAmount } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const left = status === 'PENDING' || status === 'FAILED' ? ZERO : received.sub(refundedAmount);
      const back = new Prisma.Decimal(amount);
      if (back.lte(0) || back.gt(left)) {
        throw new ConflictException({ code: 'REFUND_TOO_LARGE', message: `At most ₹${money(left)} of this payment can be refunded.` });
      }
      await tx.paymentTransaction.create({ data: { id: transactionId, paymentId, type: 'REFUND', status: isOffline ? 'SUCCEEDED' : 'PENDING', amount: back, reason } });
      await this.settle(tx, payment);
      if (isOffline) await this.tell(tx, payment, 'payment.refunded', back);
      await also(tx, paymentId);
      return true;
    });
    if (isNew && !isOffline) await this.sendRefund(transactionId);
  }

  /** Passes a recorded refund to the provider. Repeating it is safe: the provider knows our id for it. */
  async sendRefund(transactionId: string): Promise<void> {
    const refund = await this.prisma.paymentTransaction.findUniqueOrThrow({
      where: { id: transactionId },
      include: { payment: { include: { transactions: { where: { type: 'CHARGE', status: 'SUCCEEDED' } } } } },
    });
    const chargeRef = refund.payment.transactions[0]?.providerRef;
    if (!chargeRef || refund.payment.provider !== this.gateway?.provider) return;
    try {
      await this.applyRefund(await this.gateway.refund(chargeRef, refund.amount, refund.id));
    } catch (error) {
      if (error instanceof GatewayRefusal) await this.finishRefund(refund.payment, refund.id, { status: 'FAILED', failureReason: error.message });
      // Otherwise it stays pending, and PaymentSweeper asks again.
      this.logger.error(`Refund ${transactionId} was not accepted: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  async applyRefund(report: RefundReport): Promise<'APPLIED' | 'UNKNOWN'> {
    const charge = await this.prisma.paymentTransaction.findUnique({ where: { providerRef: report.chargeRef }, include: { payment: true } });
    if (!charge) return 'UNKNOWN';
    const known = await this.prisma.paymentTransaction.findFirst({
      where: { type: 'REFUND', paymentId: charge.paymentId, OR: [{ providerRef: report.ref }, ...(isUuid(report.transactionId) ? [{ id: report.transactionId }] : [])] },
    });
    await this.finishRefund(charge.payment, known?.id, { status: report.status, providerRef: report.ref, amount: report.amount });
    return 'APPLIED';
  }

  private async finishRefund(payment: Payment, id: string | undefined, data: { status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; providerRef?: string; amount?: Prisma.Decimal; failureReason?: string }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, payment);
      const before = id ? await tx.paymentTransaction.findUnique({ where: { id } }) : data.providerRef ? await tx.paymentTransaction.findUnique({ where: { providerRef: data.providerRef } }) : null;
      if (id) {
        // A late "pending" must not undo a result.
        await tx.paymentTransaction.updateMany({ where: { id, ...(data.status === 'PENDING' && { status: 'PENDING' }) }, data });
      } else if (data.providerRef && data.amount) {
        // Refunded on the provider's own website. A second report of it finds the row just made.
        const { providerRef, amount, status } = data;
        await tx.paymentTransaction.upsert({
          where: { providerRef },
          create: { paymentId: payment.id, type: 'REFUND', reason: 'Refunded on the payment provider’s website', providerRef, amount, status },
          update: { status },
        });
      }
      await this.settle(tx, payment);
      const amount = data.amount ?? before?.amount;
      if (data.status === 'SUCCEEDED' && before?.status !== 'SUCCEEDED' && amount) await this.tell(tx, payment, 'payment.refunded', amount);
    });
  }

  private tell(tx: Tx, { bookingId, orderId }: Target, event: 'payment.received' | 'payment.refunded', amount: Prisma.Decimal): Promise<void> {
    return this.notifications.queue(tx, event, bookingId ? { bookingId } : { orderId: orderId! }, { amount });
  }

  /** Works out again what is paid, from the transactions. A refund counts from the moment we ask for it. */
  private async settle(tx: Tx, target: Target): Promise<{ excess: Prisma.Decimal; isCancelled: boolean }> {
    const payments = await tx.payment.findMany({ where: { bookingId: target.bookingId, orderId: target.orderId }, include: { transactions: true } });
    let sum = ZERO;
    for (const { id, amount, status: before, refundedAmount, transactions } of payments) {
      if (!transactions.some((t) => t.type === 'CHARGE' && t.status === 'SUCCEEDED')) continue;
      const refunds = transactions.filter((t) => t.type === 'REFUND' && t.status !== 'FAILED').reduce((total, t) => total.add(t.amount), ZERO);
      const refunded = Prisma.Decimal.min(refunds, amount);
      const status: PaymentStatus = refunded.isZero() ? 'SUCCEEDED' : refunded.equals(amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      if (status !== before || !refunded.equals(refundedAmount)) await tx.payment.update({ where: { id }, data: { status, refundedAmount: refunded } });
      sum = sum.add(amount).sub(refunded);
    }
    const { total, status } = await this.read(tx, target);
    const amountPaid = Prisma.Decimal.min(sum, total);
    // Whoever has paid something is never cancelled for being late.
    const data = { amountPaid, ...(amountPaid.gt(0) && { holdExpiresAt: null }) };
    if (target.bookingId) await tx.booking.update({ where: { id: target.bookingId }, data });
    if (target.orderId) await tx.snackOrder.update({ where: { id: target.orderId }, data });
    return { excess: sum.sub(amountPaid), isCancelled: status === 'CANCELLED' };
  }

  /** Moves a booking or order on once what it waited for is paid. */
  private async advance(tx: Tx, target: Target, changedById: string | null): Promise<void> {
    if (target.orderId) {
      const order = await tx.snackOrder.findUniqueOrThrow({ where: { id: target.orderId }, include: orderInclude });
      if (order.status === 'PLACED' && order.amountPaid.gte(order.totalAmount)) await this.orders.applyStatus(tx, order, 'PAYMENT_CONFIRMED', { changedById, isPayment: true });
      return;
    }
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: target.bookingId! }, include: bookingInclude });
    if (booking.status !== 'AWAITING_PAYMENT' || booking.amountPaid.lt(booking.advanceAmount)) return;
    try {
      await this.bookings.applyStatus(tx, booking, 'CONFIRMED', { changedById, note: isPaidInFull(booking) ? 'Full payment received' : 'Advance received' });
    } catch (error) {
      // For example, the date was closed meanwhile. The money is recorded, and staff decide.
      if (!(error instanceof ConflictException)) throw error;
      this.logger.warn(`Booking ${booking.bookingNumber} is paid but could not be confirmed: ${error.message}`);
    }
  }

  async findTarget(reference: string, customerId?: string): Promise<Target> {
    const [booking, order] = await Promise.all([
      this.prisma.booking.findFirst({ where: { bookingNumber: reference, customerId }, select: { id: true } }),
      this.prisma.snackOrder.findFirst({ where: { orderNumber: reference, customerId }, select: { id: true } }),
    ]);
    if (!booking && !order) throw new NotFoundException({ code: 'REFERENCE_NOT_FOUND', message: 'We could not find this booking or order.' });
    return { bookingId: booking?.id ?? null, orderId: order?.id ?? null };
  }

  private async read(tx: Tx, { bookingId, orderId }: Target) {
    if (orderId) {
      const order = await tx.snackOrder.findUniqueOrThrow({ where: { id: orderId } });
      return { status: order.status, total: order.totalAmount, paid: order.amountPaid, advance: ZERO };
    }
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId! } });
    return { status: booking.status, total: booking.totalAmount, paid: booking.amountPaid, advance: booking.advanceAmount };
  }

  /** Always the booking or order first, as status changes do, so that nothing deadlocks. */
  async lock(tx: Tx, { bookingId, orderId }: Target): Promise<void> {
    if (bookingId) await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
    else await tx.$queryRaw`SELECT id FROM snack_orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  }
}

const isUuid = (value: string | null): value is string => value !== null && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
