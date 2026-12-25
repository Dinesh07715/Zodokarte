import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection. Browsers attach `Origin` to every cross-site write and pages cannot
 * forge it, so a write from any site but ours is refused. Clients that are not browsers
 * send neither header and carry no victim's cookie.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const { origin } = req.headers;
    const site = req.headers['sec-fetch-site'];
    const allowed = origin ? this.env.CORS_ORIGINS.includes(origin) : site === undefined || site === 'same-origin';
    if (!allowed) throw new ForbiddenException({ code: 'ORIGIN_NOT_ALLOWED', message: 'This request did not come from our website.' });
    return true;
  }
}
