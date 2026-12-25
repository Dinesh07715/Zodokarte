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

  async list(): Promise<{ sms: boolean; google: boolean }> {
    return { sms: this.otpSender.isAvailable, google: await this.google.isReady() };
  }

  async isPossible(): Promise<boolean> {
    return this.otpSender.isAvailable || this.google.isReady();
  }
}
