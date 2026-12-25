import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Header, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import { ApiFoundResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { Public } from './access.js';
import { GoogleAccountsService } from './google-accounts.service.js';
import { GoogleOAuthService, GoogleRefusal } from './google-oauth.service.js';
import { SessionService } from './session.service.js';

const LIFETIME_MS = 10 * 60_000;
const DEFAULT_PAGE = '/my-bookings';

/** One sign-in under way, kept in a cookie that only this browser has and no script can read. */
const flowSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string(), next: z.string(), connect: z.string().nullable() });
type Flow = z.output<typeof flowSchema>;
/** Codes the website turns into a message. */
type Problem = 'cancelled' | 'failed' | 'unverified' | 'blocked' | 'in_use' | 'unavailable';

const secret = () => randomBytes(32).toString('base64url');
const isSame = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Only ever a page of our website, never an address elsewhere. */
export function safePage(next: unknown, website: string): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.length > 500) return DEFAULT_PAGE;
  const url = URL.parse(next, website);
  return url?.origin === website ? url.pathname + url.search : DEFAULT_PAGE;
}

/** The browser visits these pages itself, so every answer is a redirect to a page of the website. */
@ApiTags('auth')
@Controller('auth/google')
export class GoogleController {
  private readonly logger = new Logger(GoogleController.name);
  private readonly cookieName: string;
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly google: GoogleOAuthService,
    private readonly accounts: GoogleAccountsService,
    private readonly sessions: SessionService,
    @Inject(ENV) env: Env,
  ) {
    const secure = env.NODE_ENV === 'production';
    this.cookieName = secure ? '__Host-zk_google' : 'zk_google';
    // "lax" still sends it when Google leads the browser back to us.
    this.cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
  }

  @Public()
  @Get('start')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Leads a customer to Google to sign in, or to connect Google to the account they are signed in to' })
  @ApiQuery({ name: 'next', required: false, description: 'Page of the website to open afterwards' })
  @ApiQuery({ name: 'connect', required: false, description: '1: connect to the signed-in account' })
  @ApiFoundResponse()
  async start(@Req() req: Request, @Res() res: Response, @Query('next') next?: unknown, @Query('connect') connect?: unknown): Promise<void> {
    const { config } = this.google;
    const page = safePage(next, config?.website ?? 'http://localhost');
    const user = connect === '1' ? await this.sessions.findUser(req) : undefined;
    if (!config || !(await this.google.isReady())) return this.fail(res, 'unavailable', page, connect === '1');
    if (connect === '1' && user?.role !== 'CUSTOMER') return this.fail(res, 'failed', page, false);
    const flow: Flow = { state: secret(), nonce: secret(), verifier: secret(), next: page, connect: user?.id ?? null };
    res.cookie(this.cookieName, Buffer.from(JSON.stringify(flow)).toString('base64url'), { ...this.cookieOptions, maxAge: LIFETIME_MS });
    res.redirect(this.google.authorizationUrl(config, flow));
  }

  @Public()
  @Get('callback')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Where Google sends the customer back. Checks who they are and starts their session.' })
  @ApiFoundResponse()
  async callback(@Req() req: Request, @Res() res: Response, @Query('state') state?: unknown, @Query('code') code?: unknown, @Query('error') error?: unknown): Promise<void> {
    const { config } = this.google;
    const flow = this.readFlow(req);
    res.clearCookie(this.cookieName, this.cookieOptions); // One use.
    if (!config) return this.fail(res, 'unavailable', DEFAULT_PAGE, false);
    // Without this, another website could sign a visitor in to an account that is not theirs.
    if (!flow || typeof state !== 'string' || !isSame(state, flow.state)) return this.fail(res, 'failed', safePage(flow?.next, config.website), false);
    const page = safePage(flow.next, config.website);
    const isConnecting = flow.connect !== null;
    if (error === 'access_denied') return this.fail(res, 'cancelled', page, isConnecting);
    if (typeof code !== 'string') return this.fail(res, 'failed', page, isConnecting);

    let identity;
    try {
      identity = await this.google.identify(config, code, flow);
    } catch (problem) {
      if (!(problem instanceof GoogleRefusal)) throw problem;
      this.logger.warn(`Google sign-in refused: ${problem.message}`);
      return this.fail(res, problem.reason, page, isConnecting);
    }

    if (flow.connect !== null) {
      const user = await this.sessions.findUser(req);
      if (user?.id !== flow.connect) return this.fail(res, 'failed', page, false);
      if (!(await this.accounts.connect(user.id, identity))) return this.fail(res, 'in_use', page, true);
      return res.redirect(`${config.website}/profile?google=connected`);
    }
    const customer = await this.accounts.signIn(identity);
    if (!customer) return this.fail(res, 'blocked', page, false);
    await this.sessions.start(customer, req, res);
    res.redirect(config.website + page);
  }

  private fail(res: Response, problem: Problem, page: string, isConnecting: boolean): void {
    const path = isConnecting ? `/profile?google=${problem}` : `/login?${new URLSearchParams({ next: page, google: problem }).toString()}`;
    // Without a configuration the browser completes the address itself.
    res.redirect((this.google.config?.website ?? '') + path);
  }

  private readFlow(req: Request): Flow | null {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[this.cookieName];
    if (typeof value !== 'string') return null;
    try {
      return flowSchema.safeParse(JSON.parse(Buffer.from(value, 'base64url').toString())).data ?? null;
    } catch {
      return null;
    }
  }
}
