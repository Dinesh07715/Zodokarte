import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { money } from '../common/response.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { Payment, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { GATEWAY, GatewayRefusal, isCheckoutSignature, toPaise, type Charge, type PaymentGateway } from './gateway.js';
import { PaymentLedger } from './payment-ledger.service.js';
import { bookingDue, canPayOnline, orderDue, type Due, shownPurpose } from './payment-rules.js';
import type { ConfirmPaymentDto, DueResponse, PaymentAvailabilityResponse, PaymentRequestResponse, PaymentResultResponse } from './payments.dto.js';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly ledger: PaymentLedger,
    @Inject(GATEWAY) private readonly gateway: PaymentGateway | null,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async availability(): Promise<PaymentAvailabilityResponse> {
    const settings = await this.settings.getAll();
    return {
      isAvailable: canPayOnline(settings, this.env),
      mode: this.env.PAYMENT_PROVIDER === 'mock' ? 'SIMULATED' : this.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') ? 'LIVE' : 'TEST',
      holdMinutes: settings['payments.holdMinutes'],
      reviewBookingsFirst: settings['payments.reviewBookingsFirst'],
    };
  }

  async due(customerId: string, reference: string): Promise<DueResponse> {
    const { due, deadline, booking } = await this.find(customerId, reference);
    const { 'payments.instructions': instructions } = await this.settings.getAll();
    return { ...(await this.availability()), instructions, purpose: due && shownPurpose(due.purpose, booking), amount: due ? money(due.amount) : null, deadline: deadline?.toISOString() ?? null };
  }

  /** Opens a payment for exactly what is due. The browser never says how much. */
  async start(customerId: string, reference: string): Promise<PaymentRequestResponse> {
    const { gateway } = this;
    if (!gateway || !canPayOnline(await this.settings.getAll(), this.env)) {
      throw new ConflictException({ code: 'PAYMENT_CLOSED', message: 'Online payment is not available at the moment. Please contact us.' });
    }
    const { target, due, deadline } = await this.findUpToDate(customerId, reference, gateway);
    if (deadline && deadline <= new Date()) throw new ConflictException({ code: 'PAYMENT_TOO_LATE', message: 'The time to pay has passed.' });
    if (!due) throw new ConflictException({ code: 'NOTHING_DUE', message: 'There is nothing to pay at the moment.' });

    // A second attempt uses the same request, so that the provider lets only one succeed.
    const payment = (await this.findOpen(this.prisma, gateway, target, due)) ?? (await this.open(gateway, target, due));
    return {
      id: payment.id,
      amount: money(payment.amount),
      deadline: deadline?.toISOString() ?? null,
      razorpay: gateway.provider === 'RAZORPAY' ? { keyId: this.env.RAZORPAY_KEY_ID!, orderId: payment.providerOrderId!, amountInPaise: toPaise(payment.amount) } : null,
    };
  }

  /** After the payment window closes with success. The signature is checked, then the provider itself is asked. */
  async confirm(customerId: string, id: string, dto: ConfirmPaymentDto): Promise<PaymentResultResponse> {
    const payment = await this.mine(customerId, id);
    if (payment.providerOrderId !== dto.razorpay_order_id || !isCheckoutSignature(this.env, dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Rejected a payment confirmation with a wrong signature for ${id}`);
      throw new BadRequestException({ code: 'SIGNATURE_INVALID', message: 'We could not verify this payment. If money has left your account, please contact us.' });
    }
    return this.check(customerId, id);
  }

  /** Asks the provider, for customers whose payment app did not bring them back. */
  async check(customerId: string, id: string): Promise<PaymentResultResponse> {
    const payment = await this.mine(customerId, id);
    try {
      await this.sync(payment);
    } catch (error) {
      this.logger.error(`Could not check payment ${id}: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException({ code: 'PAYMENT_UNCLEAR', message: 'We cannot see your payment yet. Please do not pay again: this page updates as soon as we know.' });
    }
    const { status } = await this.prisma.payment.findUniqueOrThrow({ where: { id } });
    return { isPaid: status !== 'PENDING' && status !== 'FAILED' };
  }

  /** Brings a payment up to date with the provider. */
  async sync({ id, providerOrderId, provider }: Payment): Promise<void> {
    const { gateway } = this;
    if (!providerOrderId || !gateway || provider !== gateway.provider) return;
    let charges: Charge[];
    try {
      charges = await gateway.charges(providerOrderId);
    } catch (error) {
      if (!(error instanceof GatewayRefusal)) throw error;
      // The provider does not know it: opened with other keys, as when going from test to live. Nobody can pay it any more.
      this.logger.warn(`Payment ${id} is closed: ${error.message}`);
      await this.prisma.payment.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'FAILED' } });
      return;
    }
    if (await this.applySettled(charges)) return; // A second approval is not collected, and the bank releases it.
    let refusal: GatewayRefusal | undefined;
    for (const charge of charges.filter((c) => c.status === 'PENDING')) {
      try {
        await this.ledger.applyCharge(await gateway.capture(charge));
        return;
      } catch (error) {
        if (!(error instanceof GatewayRefusal)) throw error;
        refusal = error;
      }
    }
    // Refused, mostly because it was collected a moment ago: by a webhook, or by Razorpay itself.
    if (refusal && !(await this.applySettled(await gateway.charges(providerOrderId)))) throw refusal;
  }

  /** Whether one of them succeeded. */
  private async applySettled(charges: Charge[]): Promise<boolean> {
    const settled = charges.filter((c) => c.status !== 'PENDING');
    for (const charge of settled) await this.ledger.applyCharge(charge);
    return settled.some((c) => c.status === 'SUCCEEDED');
  }

  async simulate(customerId: string, id: string, status: 'SUCCEEDED' | 'FAILED'): Promise<PaymentResultResponse> {
    if (this.gateway?.provider !== 'MOCK' || this.env.NODE_ENV === 'production') throw new NotFoundException();
    const { amount, providerOrderId } = await this.mine(customerId, id);
    await this.ledger.applyCharge({ ref: `mock_payment_${randomUUID()}`, orderRef: providerOrderId!, amount, status, method: 'simulated', failure: status === 'FAILED' ? 'Simulated failure' : null });
    return { isPaid: status === 'SUCCEEDED' };
  }

  private async open(gateway: PaymentGateway, target: { bookingId: string | null; orderId: string | null }, { purpose, amount }: Due): Promise<Payment> {
    const id = randomUUID();
    let providerOrderId: string;
    try {
      providerOrderId = await gateway.request(id, amount);
    } catch (error) {
      this.logger.error(`Could not start a payment: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException({ code: 'PAYMENT_UNAVAILABLE', message: 'Online payment is not answering right now. Nothing was charged. Please try again in a minute, or contact us.' });
    }
    return this.prisma.$transaction(async (tx) => {
      await this.ledger.lock(tx, target);
      // Another window may have been faster. Then both share its request, and nobody ever sees ours.
      return (await this.findOpen(tx, gateway, target, { purpose, amount })) ?? tx.payment.create({ data: { id, ...target, purpose, amount, provider: gateway.provider, providerOrderId } });
    });
  }

  private findOpen(db: Prisma.TransactionClient, gateway: PaymentGateway, target: { bookingId: string | null; orderId: string | null }, { purpose, amount }: Due): Promise<Payment | null> {
    return db.payment.findFirst({ where: { ...target, purpose, amount, provider: gateway.provider, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
  }

  /** Before asking for money again: an earlier payment may have arrived without anyone telling us. */
  private async findUpToDate(customerId: string, reference: string, gateway: PaymentGateway) {
    const found = await this.find(customerId, reference);
    const open = found.due && (await this.findOpen(this.prisma, gateway, found.target, found.due));
    if (!open) return found;
    try {
      await this.sync(open);
    } catch (error) {
      // The provider lets only one payment of a request succeed, so going on with the same one is safe.
      this.logger.warn(`Could not look into payment ${open.id} first: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
    return this.find(customerId, reference);
  }

  private async find(customerId: string, reference: string) {
    const target = await this.ledger.findTarget(reference, customerId);
    if (target.orderId) {
      const order = await this.prisma.snackOrder.findUniqueOrThrow({ where: { id: target.orderId } });
      return { target, booking: null, due: orderDue(order), deadline: order.holdExpiresAt };
    }
    const booking = await this.prisma.booking.findUniqueOrThrow({ where: { id: target.bookingId! } });
    return { target, booking, due: bookingDue(booking), deadline: booking.holdExpiresAt };
  }

  private async mine(customerId: string, id: string): Promise<Payment> {
    const payment = await this.prisma.payment.findFirst({ where: { id, OR: [{ booking: { customerId } }, { order: { customerId } }] } });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'We could not find this payment.' });
    return payment;
  }
}
