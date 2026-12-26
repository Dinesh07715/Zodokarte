import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Controller, ForbiddenException, Get, Headers, HttpCode, Inject, Logger, Post, Query, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { Public } from '../auth/access.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const metaBody = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            statuses: z.array(z.object({ id: z.string(), status: z.string(), errors: z.array(z.object({ title: z.string().optional(), message: z.string().optional() })).optional() })).default([]),
          }),
        }),
      ),
    }),
  ),
});
const resendBody = z.object({ type: z.string(), data: z.object({ email_id: z.string().optional(), bounce: z.object({ message: z.string().optional() }).optional() }) });
const MAX_AGE_SECONDS = 300;

const isSame = (expected: string, given: string) => {
  const [a, b] = [Buffer.from(expected), Buffer.from(given)];
  return a.length === b.length && timingSafeEqual(a, b);
};
const badSignature = () => new BadRequestException({ code: 'SIGNATURE_INVALID', message: 'Invalid signature.' });

/** Delivery reports. Only a genuine report turns "sent" into "delivered". */
@SkipThrottle()
@Public()
@ApiExcludeController()
@Controller('webhooks')
export class DeliveryWebhooksController {
  private readonly logger = new Logger(DeliveryWebhooksController.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Meta calls this once, when the owner enters the address. */
  @Get('whatsapp')
  verify(@Query() query: Record<string, unknown>): string {
    const token = this.env.WHATSAPP_VERIFY_TOKEN;
    const { 'hub.verify_token': given, 'hub.challenge': challenge } = query;
    if (!token || typeof given !== 'string' || !isSame(token, given) || typeof challenge !== 'string' || !/^\w{1,100}$/.test(challenge)) throw new ForbiddenException();
    return challenge;
  }

  @Post('whatsapp')
  @HttpCode(200)
  async whatsapp(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature = ''): Promise<void> {
    const secret = this.env.WHATSAPP_APP_SECRET;
    if (!secret || !req.rawBody || !isSame(`sha256=${createHmac('sha256', secret).update(req.rawBody).digest('hex')}`, signature)) throw badSignature();
    for (const { changes } of metaBody.parse(req.body).entry) {
      for (const { id, status, errors } of changes.flatMap((c) => c.value.statuses)) {
        if (status === 'delivered' || status === 'read') await this.delivered(id);
        if (status === 'failed') await this.failed(id, errors?.[0]?.message ?? errors?.[0]?.title ?? 'WhatsApp could not deliver it');
      }
    }
  }

  @Post('resend')
  @HttpCode(200)
  async email(@Req() req: RawBodyRequest<Request>, @Headers('svix-id') id = '', @Headers('svix-timestamp') timestamp = '', @Headers('svix-signature') signatures = ''): Promise<void> {
    const secret = this.env.RESEND_WEBHOOK_SECRET;
    const isRecent = Math.abs(Date.now() / 1000 - Number(timestamp)) < MAX_AGE_SECONDS;
    if (!secret || !req.rawBody || !isRecent) throw badSignature();
    const expected = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.`).update(req.rawBody).digest('base64');
    if (!signatures.split(' ').some((signature) => isSame(`v1,${expected}`, signature))) throw badSignature();
    const { type, data } = resendBody.parse(req.body);
    if (!data.email_id) return;
    if (type === 'email.delivered') await this.delivered(data.email_id);
    if (type === 'email.bounced') await this.failed(data.email_id, data.bounce?.message ?? 'The address does not accept it');
  }

  /** Reports can arrive in any order. Delivered is final. */
  private async delivered(providerMessageId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { providerMessageId, status: { in: ['SENT', 'FAILED'] } }, data: { status: 'DELIVERED', deliveredAt: new Date(), error: null } });
  }
  private async failed(providerMessageId: string, error: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({ where: { providerMessageId, status: 'SENT' }, data: { status: 'FAILED', error: error.slice(0, 500) } });
    if (count > 0 || (await this.prisma.notification.count({ where: { providerMessageId } })) > 0) return;
    // Sign-in codes are not in the list of messages.
    this.logger.warn(`Not delivered, and not in the list of messages: ${error.slice(0, 200).replace(/\d{6,}/g, '…')}`);
  }
}
