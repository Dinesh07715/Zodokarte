import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import { IsIndianMobile } from '../common/validators.js';
import { UserRole } from '../generated/prisma/client.js';
import { CurrentUser, Guessable, OptionalAuth, Public, Roles, StaffMayChange, StaffOnly, type AuthUser } from './access.js';
import { OTP_RULES, OtpService } from './otp.service.js';
import { IsNewPassword } from './password.js';
import { PhoneAccountsService } from './phone-accounts.service.js';
import { SessionService } from './session.service.js';
import { SignInMethods } from './sign-in-methods.service.js';
import { StaffLoginService } from './staff-login.service.js';

class RequestOtpDto {
  @ApiProperty({ example: '9876543210' }) @IsIndianMobile() phone!: string;
}
class VerifyOtpDto extends RequestOtpDto {
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' }) code!: string;
}
class StaffLoginDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @IsString() @MaxLength(200) password!: string;
}
class ChangePasswordDto {
  @ApiProperty() @IsString() @MaxLength(200) current!: string;
  @ApiProperty() @IsNewPassword() password!: string;
}
class OtpSentResponse {
  @ApiProperty({ enum: ['WHATSAPP', 'SMS', 'DEVELOPMENT_LOG'], description: 'DEVELOPMENT_LOG: the code was printed in the API log, not sent' }) channel!: string;
  @ApiProperty() expiresInSeconds!: number;
  @ApiProperty() resendAfterSeconds!: number;
}
class SignedInResponse {
  @ApiProperty({ description: 'The account was made just now' }) isNew!: boolean;
}
class PhoneConnectedResponse {
  @ApiProperty({ enum: ['SAME', 'JOINED', 'OTHER'], description: 'SAME: theirs now has the number. JOINED: they continue in the account the number had, and Google opens it too. OTHER: they continue in that one, and the one of Google stays apart.' })
  account!: 'SAME' | 'JOINED' | 'OTHER';
}
class SignInMethodsResponse {
  @ApiProperty({ description: 'A code by text message' }) sms!: boolean;
  @ApiProperty({ description: 'A code by WhatsApp: Meta has accepted our settings and approved the template' }) whatsapp!: boolean;
  @ApiProperty({ description: 'Google has accepted our credentials' }) google!: boolean;
}
class SessionUserResponse {
  @ApiProperty({ enum: UserRole }) role!: UserRole;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}
class SessionResponse {
  @ApiProperty({ type: SessionUserResponse, nullable: true, description: 'null: not signed in' }) user!: SessionUserResponse | null;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly phones: PhoneAccountsService,
    private readonly staff: StaffLoginService,
    private readonly sessions: SessionService,
    private readonly methods: SignInMethods,
  ) {}

  @Public()
  @Get('methods')
  @ApiOperation({ summary: 'How customers can sign in at the moment' })
  @ApiOkResponse({ type: SignInMethodsResponse })
  listMethods(): Promise<SignInMethodsResponse> {
    return this.methods.list();
  }

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a sign-in code to a customer' })
  @ApiOkResponse({ type: OtpSentResponse })
  async requestOtp(@Body() dto: RequestOtpDto, @Req() req: Request): Promise<OtpSentResponse> {
    const channel = await this.otp.request(dto.phone, req.ip);
    return { channel, expiresInSeconds: OTP_RULES.lifetimeSeconds, resendAfterSeconds: OTP_RULES.resendAfterSeconds };
  }

  @Public()
  @Guessable()
  @Post('otp/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign a customer in with their code. The first time, this makes their account.' })
  @ApiOkResponse({ type: SignedInResponse })
  async verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<SignedInResponse> {
    const { user, isNew } = await this.otp.verify(dto.phone, dto.code);
    await this.sessions.start(user, req, res);
    return { isNew };
  }

  @Roles('CUSTOMER')
  @Guessable()
  @Post('otp/connect')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add a mobile number, proven with a code, to a customer who signed in with Google. If the number already has an account, they continue in that one.' })
  @ApiOkResponse({ type: PhoneConnectedResponse })
  async connectPhone(@CurrentUser() user: AuthUser, @Body() dto: VerifyOtpDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<PhoneConnectedResponse> {
    await this.otp.prove(dto.phone, dto.code);
    const account = await this.phones.connect(user.id, dto.phone);
    if (account.id === user.id) return { account: 'SAME' };
    await this.sessions.start(account, req, res);
    return { account: (await this.phones.exists(user.id)) ? 'OTHER' : 'JOINED' };
  }

  @Public()
  @Guessable()
  @Post('staff/login')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign in the owner or staff' })
  async staffLogin(@Body() dto: StaffLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.sessions.start(await this.staff.login(dto.email, dto.password), req, res);
  }

  @StaffOnly()
  @StaffMayChange()
  @Guessable()
  @Post('staff/password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Change your own password. Ends your sessions everywhere else.' })
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.staff.changePassword(user.id, dto.current, dto.password);
    await this.sessions.start(user, req, res);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'End this session' })
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    return this.sessions.end(req, res);
  }

  @OptionalAuth()
  @Get('session')
  @ApiOperation({ summary: 'Who is signed in' })
  @ApiOkResponse({ type: SessionResponse })
  session(@CurrentUser() user?: AuthUser): SessionResponse {
    return { user: user ? { role: user.role, name: user.name, phone: user.phone, email: user.email } : null };
  }
}
