import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { sendMsg91Otp } from '../notifications/msg91.js';
import { ProviderRefusal } from '../notifications/provider-refusal.js';

/** How long a code works. */
export const OTP_MINUTES = 5;
export type OtpChannel = 'SMS' | 'DEVELOPMENT_LOG';

/** Without a provider only development can deliver a code, and it says so. A code is never logged beside a real provider. */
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

  async send(phone: string, code: string): Promise<OtpChannel> {
    this.assertAvailable();
    if (this.env.SMS_PROVIDER === 'msg91') {
      try {
        await sendMsg91Otp(this.env, phone, code, OTP_MINUTES);
      } catch (error) {
        this.logger.error(`Sign-in code could not be sent: ${error instanceof ProviderRefusal ? error.message : 'the provider did not answer'}`);
        throw new ServiceUnavailableException({ code: 'SMS_FAILED', message: 'We could not send the code. Please check the number and try again in a minute.' });
      }
      return 'SMS';
    }
    this.logger.warn(`Development sign-in code for ${phone}: ${code}`);
    return 'DEVELOPMENT_LOG';
  }
}
