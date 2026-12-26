import { Injectable } from '@nestjs/common';
import { GoogleOAuthService } from './google-oauth.service.js';
import { OtpSender } from './otp-sender.js';

/** Ways for customers to sign in. Booking and ordering need at least one that works. */
@Injectable()
export class SignInMethods {
  constructor(
    private readonly otpSender: OtpSender,
    private readonly google: GoogleOAuthService,
  ) {}

  async list(): Promise<{ sms: boolean; whatsapp: boolean; google: boolean }> {
    const [ways, google] = await Promise.all([this.otpSender.ways(), this.google.isReady()]);
    return { ...ways, google };
  }

  async isPossible(): Promise<boolean> {
    return Object.values(await this.list()).includes(true);
  }
}
