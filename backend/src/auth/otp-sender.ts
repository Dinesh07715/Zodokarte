import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

export type OtpChannel = 'SMS' | 'DEVELOPMENT_LOG';

/** Phase 6 adds the SMS provider here. Until then only development can deliver a code, and it says so. */
@Injectable()
export class OtpSender {
  private readonly logger = new Logger(OtpSender.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get isAvailable(): boolean {
    return this.env.SMS_PROVIDER !== 'none';
  }

  assertAvailable(): void {
    if (!this.isAvailable) {
      throw new ServiceUnavailableException({ code: 'SIGN_IN_UNAVAILABLE', message: 'Sign-in by SMS is not available yet.' });
    }
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- a real provider will be asynchronous
  async send(phone: string, code: string): Promise<OtpChannel> {
    this.assertAvailable();
    this.logger.warn(`Development sign-in code for ${phone}: ${code}`);
    return 'DEVELOPMENT_LOG';
  }
}
