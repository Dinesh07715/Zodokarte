import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './access.js';

const HOUR = 3_600_000;
const LIFETIME = { customer: 30 * 24 * HOUR, staff: 12 * HOUR };

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionService {
  private readonly cookieName: string;
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) env: Env,
  ) {
    const secure = env.NODE_ENV === 'production';
    // __Host- makes the browser refuse the cookie unless it is Secure and bound to this exact host.
    this.cookieName = secure ? '__Host-zk_session' : 'zk_session';
    this.cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
  }

  async start(user: { id: string; role: UserRole }, req: Request, res: Response): Promise<void> {
    await this.end(req, res); // One browser holds one session.
    const token = randomBytes(32).toString('base64url');
    const lifetime = user.role === 'CUSTOMER' ? LIFETIME.customer : LIFETIME.staff;
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hash(token),
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']?.slice(0, 300),
        expiresAt: new Date(Date.now() + lifetime),
      },
    });
    res.cookie(this.cookieName, token, { ...this.cookieOptions, maxAge: lifetime });
  }

  async end(req: Request, res: Response): Promise<void> {
    const token = this.readToken(req);
    if (!token) return;
    await this.prisma.session.updateMany({ where: { tokenHash: hash(token), revokedAt: null }, data: { revokedAt: new Date() } });
    res.clearCookie(this.cookieName, this.cookieOptions);
  }

  async findUser(req: Request): Promise<AuthUser | undefined> {
    const token = this.readToken(req);
    if (!token) return undefined;
    const now = new Date();
    const session = await this.prisma.session.findFirst({
      where: { tokenHash: hash(token), revokedAt: null, expiresAt: { gt: now }, user: { status: 'ACTIVE', deletedAt: null } },
      include: { user: { include: { profile: true } } },
    });
    if (!session) return undefined;
    if (now.getTime() - session.lastSeenAt.getTime() > HOUR) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    }
    const { id, role, phone, email, profile } = session.user;
    return { id, role, phone, email: email ?? profile?.contactEmail ?? null, name: profile?.fullName ?? null };
  }

  private readToken(req: Request): string | undefined {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[this.cookieName];
    return typeof value === 'string' ? value : undefined;
  }
}
