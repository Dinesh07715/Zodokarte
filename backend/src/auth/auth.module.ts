import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { GoogleAccountsService } from './google-accounts.service.js';
import { GoogleController } from './google.controller.js';
import { GoogleOAuthService } from './google-oauth.service.js';
import { OtpSender } from './otp-sender.js';
import { OtpService } from './otp.service.js';
import { SessionService } from './session.service.js';
import { SignInMethods } from './sign-in-methods.service.js';
import { StaffLoginService } from './staff-login.service.js';

@Module({
  controllers: [AuthController, GoogleController],
  providers: [OtpSender, OtpService, SessionService, StaffLoginService, GoogleOAuthService, GoogleAccountsService, SignInMethods],
  exports: [SignInMethods, SessionService],
})
export class AuthModule {}
