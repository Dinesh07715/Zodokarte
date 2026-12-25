import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { googleConfig, type GoogleConfig } from './google-config.js';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TIMEOUT_MS = 8000;
/** How long Google's answer about our credentials is believed. */
const RECHECK_MS = { accepted: 3_600_000, refused: 60_000 };

const tokens = z.object({ id_token: z.string() });
const refusal = z.object({ error: z.string() });
const claims = z.object({ sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.boolean(), nonce: z.string(), azp: z.string().optional(), name: z.string().optional() });

export interface GoogleIdentity {
  /** Google's own id of the account. Never changes, unlike the address. */
  subject: string;
  /** Lower-case. Google has verified that it belongs to the account. */
  email: string;
  name: string | null;
}

/** `reason` says which message the customer sees. Details are for the log only. */
export class GoogleRefusal extends Error {
  constructor(
    readonly reason: 'failed' | 'unverified',
    message: string,
  ) {
    super(message);
  }
}

/** Talks to Google: OpenID Connect with an authorization code and PKCE. The client secret never leaves this server. */
@Injectable()
export class GoogleOAuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GoogleOAuthService.name);
  readonly config: GoogleConfig | null;
  private readonly keys = createRemoteJWKSet(new URL(KEYS_URL), { timeoutDuration: TIMEOUT_MS, [customFetch]: (url, options) => fetch(url, options) });
  private checked?: { accepted: boolean; until: number };
  private checking?: Promise<boolean>;

  constructor(@Inject(ENV) env: Env) {
    this.config = googleConfig(env);
  }

  onApplicationBootstrap(): void {
    void this.isReady(); // So that the first visitor does not wait for it.
  }

  /** Whether Google accepts our credentials, not merely whether variables are filled in. */
  async isReady(): Promise<boolean> {
    if (!this.config) return false;
    if (this.checked && Date.now() < this.checked.until) return this.checked.accepted;
    this.checking ??= this.checkCredentials(this.config).finally(() => (this.checking = undefined));
    return this.checked?.accepted ? true : this.checking;
  }

  /**
   * Offers Google a code that cannot exist. It looks at the client first, so "invalid_grant" means
   * that the id and secret were accepted; anything else means that nobody could sign in.
   */
  private async checkCredentials(config: GoogleConfig): Promise<boolean> {
    let accepted: boolean;
    try {
      const { body } = await this.requestToken(config, 'configuration-check', 'configuration-check-configuration-check-1234');
      const error = refusal.safeParse(body).data?.error;
      accepted = error === 'invalid_grant';
      if (!accepted) this.logger.error(`Google sign-in is off: Google answered "${error ?? 'something unexpected'}" to our credentials`);
    } catch {
      // Google being out of reach for a moment says nothing about credentials it accepted before.
      accepted = this.checked?.accepted ?? false;
      this.logger.warn('Google could not be reached to check the sign-in credentials');
      this.checked = { accepted, until: Date.now() + RECHECK_MS.refused };
      return accepted;
    }
    this.checked = { accepted, until: Date.now() + (accepted ? RECHECK_MS.accepted : RECHECK_MS.refused) };
    return accepted;
  }

  authorizationUrl(config: GoogleConfig, { state, nonce, verifier }: { state: string; nonce: string; verifier: string }): string {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account', // On a shared phone, the last person's account must not be used silently.
    }).toString();
    return url.toString();
  }

  /** Exchanges the code and checks the ID token: signature, issuer, audience, age, nonce and verified address. */
  async identify(config: GoogleConfig, code: string, { nonce, verifier }: { nonce: string; verifier: string }): Promise<GoogleIdentity> {
    const { status, body } = await this.requestToken(config, code, verifier).catch(() => {
      throw new GoogleRefusal('failed', 'Google did not answer');
    });
    const issued = tokens.safeParse(body);
    if (status !== 200 || !issued.success) throw new GoogleRefusal('failed', `Google refused the code: ${refusal.safeParse(body).data?.error ?? status}`);

    const verified = await jwtVerify(issued.data.id_token, this.keys, {
      issuer: ISSUERS,
      audience: config.clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
      maxTokenAge: '10 minutes',
      clockTolerance: 30,
    }).catch((error: unknown) => {
      throw new GoogleRefusal('failed', `ID token refused: ${error instanceof Error ? error.message : 'unknown'}`);
    });
    const parsed = claims.safeParse(verified.payload);
    if (!parsed.success) throw new GoogleRefusal('failed', 'ID token lacks a claim we need');
    const { sub, email, email_verified, azp, name } = parsed.data;
    if (parsed.data.nonce !== nonce) throw new GoogleRefusal('failed', 'ID token belongs to another sign-in');
    if (azp !== undefined && azp !== config.clientId) throw new GoogleRefusal('failed', 'ID token was issued to another application');
    if (!email_verified) throw new GoogleRefusal('unverified', 'Google has not verified the address');
    return { subject: sub, email: email.toLowerCase(), name: name?.trim().slice(0, 100) || null };
  }

  private async requestToken(config: GoogleConfig, code: string, verifier: string): Promise<{ status: number; body: unknown }> {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 500) throw new Error(`Google answered ${res.status}`);
    return { status: res.status, body: await res.json().catch((): unknown => null) };
  }
}
