import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { CallbackRequest } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { callbackTime } from './callback-rules.js';
import type { CallbackResponse, RequestCallbackDto } from './callbacks.dto.js';

export const CALLBACK_LIMITS = { perPhonePerDay: 3, perAddressPerHour: 10 };
const HOUR = 3_600_000;

export const toCallback = (row: CallbackRequest): CallbackResponse => ({ name: row.name, phone: row.phone, reason: row.reason, preferredAt: row.preferredAt.toISOString() });

@Injectable()
export class CallbacksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async request({ website, date, time, ...dto }: RequestCallbackDto, ipAddress?: string): Promise<CallbackResponse> {
    // Said openly rather than faked, in case a real person's browser filled the hidden field in.
    if (website) throw new BadRequestException({ code: 'LOOKS_AUTOMATED', message: 'This request looks automated, so it was not sent. Please call or message us instead.' });
    const settings = await this.settings.getAll();
    if (!settings['callbacks.enabled']) throw new ConflictException({ code: 'CALLBACKS_CLOSED', message: 'We are not taking callback requests at the moment. Please call or message us.' });
    const when = callbackTime(settings, date, time, new Date());

    const row = await this.prisma.$transaction(async (tx) => {
      // One at a time per visitor and per number, so that parallel requests cannot slip past the checks.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`callback-from:${ipAddress ?? ''}`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`callback-to:${dto.phone}`}))`;
      const repeat = await tx.callbackRequest.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
      if (repeat) return repeat;
      if ('problem' in when) throw new BadRequestException({ code: 'CALLBACK_TIME', message: when.problem });

      const open = await tx.callbackRequest.findFirst({ where: { phone: dto.phone, reason: dto.reason, status: 'NEW' } });
      if (open) throw new ConflictException({ code: 'ALREADY_REQUESTED', message: 'We already have this request for your number, and will call you.' });

      const now = Date.now();
      const byPhone = await tx.callbackRequest.count({ where: { phone: dto.phone, createdAt: { gt: new Date(now - 24 * HOUR) } } });
      const byAddress = ipAddress ? await tx.callbackRequest.count({ where: { ipAddress, createdAt: { gt: new Date(now - HOUR) } } }) : 0;
      if (byPhone >= CALLBACK_LIMITS.perPhonePerDay || byAddress >= CALLBACK_LIMITS.perAddressPerHour) {
        throw new HttpException({ code: 'TOO_MANY_CALLBACKS', message: 'Too many callback requests. Please call or message us instead.' }, HttpStatus.TOO_MANY_REQUESTS);
      }
      const created = await tx.callbackRequest.create({ data: { ...dto, preferredAt: when.at, ipAddress } });
      await this.notifications.queue(tx, 'staff.callback', { callbackId: created.id });
      return created;
    });
    return toCallback(row);
  }
}
