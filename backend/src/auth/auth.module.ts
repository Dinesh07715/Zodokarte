import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { OtpSender } from './otp-sender.js';
import { OtpService } from './otp.service.js';
import { SessionService } from './session.service.js';
import { StaffLoginService } from './staff-login.service.js';

@Module({
  controllers: [AuthController],
  providers: [OtpSender, OtpService, SessionService, StaffLoginService],
  exports: [OtpSender, SessionService],
})
export class AuthModule {}
