import { createHash } from 'node:crypto';
import { BadRequestException, Controller, Headers, HttpCode, Inject, Logger, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../auth/access.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isWebhookSignature, parseWebhook } from './gateway.js';
import { PaymentLedger } from './payment-ledger.service.js';
import { PaymentsService } from './payments.service.js';

/** Razorpay may repeat events and send them in any order. An error here makes it send the event again. */
@SkipThrottle()
@Public()
@ApiTags('payments')
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  private readonly logger = new Logger(RazorpayWebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: PaymentLedger,
    private readonly payments: PaymentsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'For Razorpay only: every call must carry a valid signature' })
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') signature = '', @Headers('x-razorpay-event-id') givenId?: string): Promise<void> {
    if (!req.rawBody || !isWebhookSignature(this.env, req.rawBody, signature)) {
      throw new BadRequestException({ code: 'SIGNATURE_INVALID', message: 'Invalid signature.' });
    }
    const { event, charge, refund } = parseWebhook(req.body);
    const eventId = givenId ?? createHash('sha256').update(req.rawBody).digest('hex');
    // Only what we use is kept: the original can hold card and contact details.
    const kept = charge ?? refund;
    const payload = kept ? { ref: kept.ref, amount: kept.amount.toFixed(2), status: kept.status } : {};
    const where = { provider_eventId: { provider: 'RAZORPAY', eventId } };
    const row = await this.prisma.webhookEvent.upsert({ where, create: { provider: 'RAZORPAY', eventId, eventType: event, payload }, update: {} });
    if (row.processedAt) return;

    try {
      let result = 'UNKNOWN';
      if (refund) result = await this.ledger.applyRefund(refund);
      else if (charge?.status === 'PENDING') {
        // Approved by the bank but not collected yet: sync collects it.
        const payment = await this.prisma.payment.findUnique({ where: { providerOrderId: charge.orderRef } });
        if (payment) {
          await this.payments.sync(payment);
          result = 'APPLIED';
        }
      } else if (charge) result = await this.ledger.applyCharge(charge);
      await this.prisma.webhookEvent.update({ where, data: { processedAt: new Date(), error: result === 'UNKNOWN' ? 'Not about one of our payments' : null } });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Webhook ${event} ${eventId} failed: ${message}`);
      await this.prisma.webhookEvent.update({ where, data: { error: message.slice(0, 500) } });
      throw error;
    }
  }
}
