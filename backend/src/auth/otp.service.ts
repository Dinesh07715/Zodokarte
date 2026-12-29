import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CodeNotSent } from './code-not-sent.js';
import { Msg91WidgetService } from './msg91-widget.service.js';
import { OTP_MINUTES, OtpSender, type OtpChannel } from './otp-sender.js';

export const OTP_RULES = {
  lifetimeSeconds: OTP_MINUTES * 60,
  resendAfterSeconds: 60,
  maxAttempts: 5,
  maxPerPhonePerHour: 5,
};

/** In place of a hash: MSG91's name for the request, when the code is one that MSG91 made. */
const AT_MSG91 = 'msg91:';

const refused = (code: string, message: string) => new BadRequestException({ code, message });
const tooMany = (message: string) => new HttpException({ code: 'TOO_MANY_CODES', message }, HttpStatus.TOO_MANY_REQUESTS);

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: OtpSender,
    private readonly widget: Msg91WidgetService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async request(phone: string, ipAddress?: string): Promise<OtpChannel> {
    await this.sender.assertAvailable();
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const id = await this.prisma.$transaction(async (tx) => {
      // One request at a time per number, so that parallel ones cannot slip past the limits.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`;
      const now = Date.now();
      const hourAgo = new Date(now - 3_600_000);
      const recent = await tx.otpVerification.findMany({ where: { phone, createdAt: { gt: hourAgo } }, orderBy: { createdAt: 'desc' } });
      const fromIp = ipAddress ? await tx.otpVerification.count({ where: { ipAddress, createdAt: { gt: hourAgo } } }) : 0;
      const [last] = recent;
      if (last && now - last.createdAt.getTime() < OTP_RULES.resendAfterSeconds * 1000) {
        throw tooMany('Please wait a minute before asking for another code.');
      }
      if (recent.length >= OTP_RULES.maxPerPhonePerHour || fromIp >= this.env.OTP_MAX_PER_ADDRESS) {
        throw tooMany('Too many codes requested. Please try again in an hour.');
      }
      if ((await tx.otpVerification.count({ where: { createdAt: { gt: hourAgo } } })) >= this.env.OTP_MAX_PER_HOUR) {
        this.logger.error('OTP_MAX_PER_HOUR reached: no sign-in codes are sent for now. Somebody may be abusing sign-in.');
        throw new HttpException({ code: 'SIGN_IN_BUSY', message: 'We cannot send codes at the moment. Please try again later, or call or message us.' }, HttpStatus.TOO_MANY_REQUESTS);
      }
      const row = await tx.otpVerification.create({
        data: { phone, ipAddress, codeHash: this.hash(phone, code), expiresAt: new Date(now + OTP_RULES.lifetimeSeconds * 1000) },
      });
      return row.id;
    });
    try {
      if (!this.widget.isChosen) return await this.sender.send(phone, code);
      // MSG91 makes its own code. Until its answer is here, the row holds ours, which nobody was told.
      const reference = await this.widget.send(phone);
      await this.prisma.otpVerification.update({ where: { id }, data: { codeHash: AT_MSG91 + reference } });
      return 'SMS';
    } catch (error) {
      // An unsent code must not use up the limit, unless the provider says otherwise.
      if (!(error instanceof CodeNotSent && error.counts)) await this.prisma.otpVerification.delete({ where: { id } });
      throw error;
    }
  }

  /** Checks the newest code for `phone` and uses it up. Returning means that whoever sent it has the phone. */
  async prove(phone: string, code: string): Promise<void> {
    const invalid = refused('CODE_INVALID', 'That code is wrong. Please check it, or ask for a new one.');
    const expired = refused('CODE_EXPIRED', 'That code has expired. Please ask for a new one.');
    const tooManyTries = refused('TOO_MANY_TRIES', 'Too many wrong tries. Please ask for a new code.');
    const latest = await this.prisma.otpVerification.findFirst({ where: { phone, purpose: 'LOGIN' }, orderBy: { createdAt: 'desc' } });
    if (!latest) throw invalid;

    // Count the attempt before comparing, in one statement, so parallel guesses cannot exceed the limit.
    const usable = { id: latest.id, consumedAt: null, expiresAt: { gt: new Date() } };
    const { count } = await this.prisma.otpVerification.updateMany({
      where: { ...usable, attempts: { lt: OTP_RULES.maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    if (count === 0) {
      const { consumedAt, expiresAt } = await this.prisma.otpVerification.findUniqueOrThrow({ where: { id: latest.id } }); // As it is now.
      if (consumedAt) throw invalid;
      if (expiresAt <= new Date()) throw expired;
      throw tooManyTries;
    }
    if (latest.codeHash.startsWith(AT_MSG91)) {
      const verdict = await this.widget.check(latest.codeHash.slice(AT_MSG91.length), phone, code);
      if (verdict === 'expired') throw expired;
      if (verdict === 'too many tries') throw tooManyTries;
      if (verdict !== 'right') throw invalid;
    } else if (!timingSafeEqual(Buffer.from(latest.codeHash, 'hex'), Buffer.from(this.hash(phone, code), 'hex'))) throw invalid;
    const consumed = await this.prisma.otpVerification.updateMany({ where: usable, data: { consumedAt: new Date() } });
    if (consumed.count === 0) throw invalid;
  }

  /** Signs in with a code. The account is created the first time. */
  async verify(phone: string, code: string): Promise<{ user: User; isNew: boolean }> {
    await this.prove(phone, code);
    const isNew = (await this.prisma.user.count({ where: { phone } })) === 0;
    const user = await this.prisma.user.upsert({
      where: { phone },
      create: { phone, phoneVerifiedAt: new Date(), lastLoginAt: new Date(), profile: { create: {} } },
      update: {},
    });
    // Staff must use their password: a phone code alone may never open a staff account.
    if (user.role !== 'CUSTOMER' || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new ForbiddenException({ code: 'ACCOUNT_UNAVAILABLE', message: 'This number cannot sign in here. Please contact us.' });
    }
    return { isNew, user: await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), phoneVerifiedAt: user.phoneVerifiedAt ?? new Date() } }) };
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.env.OTP_HASH_SECRET).update(`${phone}:${code}`).digest('hex');
  }
}
