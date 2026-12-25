import { HttpException, Injectable, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, verifyPassword } from './password.js';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class StaffLoginService {
  private readonly decoyHash = hashPassword('no account has this password');

  constructor(private readonly prisma: PrismaService) {}

  /** Every failure looks and takes the same, so nobody can learn which addresses have accounts. */
  async login(email: string, password: string): Promise<User> {
    const failure = new UnauthorizedException({
      code: 'LOGIN_FAILED',
      message: `The email or password is wrong. After ${MAX_FAILURES} failures an account is locked for ${LOCK_MINUTES} minutes.`,
    });
    const user = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase(), role: { not: 'CUSTOMER' }, status: 'ACTIVE', deletedAt: null },
    });
    const matches = await verifyPassword(user?.passwordHash ?? (await this.decoyHash), password);
    if (!user || (user.lockedUntil && user.lockedUntil > new Date())) throw failure;

    if (!matches) {
      const { failedLoginAttempts } = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      if (failedLoginAttempts >= MAX_FAILURES) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
        });
      }
      throw failure;
    }
    return this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
  }

  /** Counts wrong guesses like signing in does. The caller must start a new session. */
  async changePassword(id: string, current: string, password: string): Promise<void> {
    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id } });
    try {
      await this.login(email ?? '', current);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      throw new UnprocessableEntityException({ code: 'PASSWORD_WRONG', message: `Your current password is not right. After ${MAX_FAILURES} failures an account is locked for ${LOCK_MINUTES} minutes.` });
    }
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { passwordHash } }),
      this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }
}
