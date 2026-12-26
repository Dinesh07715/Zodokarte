import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { sendMsg91Otp } from '../notifications/msg91.js';
import { ProviderRefusal } from '../notifications/provider-refusal.js';
import { Msg91WidgetService } from './msg91-widget.service.js';
import { WhatsAppOtpService } from './whatsapp-otp.service.js';

/** How long a code works. */
export const OTP_MINUTES = 5;
export type OtpChannel = 'WHATSAPP' | 'SMS' | 'DEVELOPMENT_LOG';

/** One way at a time, chosen with OTP_PROVIDER: a code that WhatsApp cannot deliver is not sent by SMS instead. Without a provider only development can deliver a code, and it says so. A code is never logged beside a real provider. */
@Injectable()
export class OtpSender {
  private readonly logger = new Logger(OtpSender.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly whatsapp: WhatsAppOtpService,
    private readonly widget: Msg91WidgetService,
  ) {}

  /** The ways that work now. At most one is true. */
  async ways(): Promise<{ sms: boolean; whatsapp: boolean }> {
    if (this.env.OTP_PROVIDER === 'whatsapp') return { sms: false, whatsapp: await this.whatsapp.isReady() };
    if (this.widget.isChosen) return { sms: await this.widget.isReady(), whatsapp: false };
    return { sms: this.env.SMS_PROVIDER !== 'none', whatsapp: false };
  }

  async assertAvailable(): Promise<void> {
    const { sms, whatsapp } = await this.ways();
    if (!sms && !whatsapp) throw new ServiceUnavailableException({ code: 'SIGN_IN_UNAVAILABLE', message: 'Sign-in with a code is not available at the moment.' });
  }

  /** Sends a code of ours. With the MSG91 widget there is none: MSG91 makes it. */
  async send(phone: string, code: string): Promise<OtpChannel> {
    await this.assertAvailable();
    if (this.env.OTP_PROVIDER === 'whatsapp') {
      await this.whatsapp.send(phone, code);
      return 'WHATSAPP';
    }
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
