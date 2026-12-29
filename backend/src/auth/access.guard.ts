import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCESS, STAFF_MAY_CHANGE, type Access, type AuthRequest } from './access.js';
import { SessionService } from './session.service.js';

const READS = new Set(['GET', 'HEAD']);

/** Runs on every route and lets nobody in unless the route says who may enter. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [context.getHandler(), context.getClass()]) ?? [];
    if (access === 'public') return true;

    const req = context.switchToHttp().getRequest<AuthRequest>();
    req.user = await this.sessions.findUser(req);
    if (access === 'optional') return true;
    if (!req.user) throw new UnauthorizedException({ code: 'SIGN_IN_REQUIRED', message: 'Please sign in to continue.' });
    if (!access.includes(req.user.role)) throw new ForbiddenException({ code: 'NOT_ALLOWED', message: 'Your account cannot do this.' });
    if (req.user.role === 'STAFF' && !READS.has(req.method) && !this.reflector.get<boolean | undefined>(STAFF_MAY_CHANGE, context.getHandler())) {
      throw new ForbiddenException({ code: 'VIEW_ONLY', message: 'Your account can look at this, but not change it. Please ask an admin.' });
    }
    return true;
  }
}
