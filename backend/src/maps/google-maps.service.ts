import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

export const GOOGLE_APIS = ['suggestions', 'placeDetails', 'geocoding', 'routes'] as const;
export type GoogleApi = (typeof GOOGLE_APIS)[number];
export type MapsUsage = Record<GoogleApi, number>;

const TIMEOUT_MS = 5000;
/** Of the day's limit. Said once a day in the log. */
const WARN_AT = 0.8;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const none = (): MapsUsage => ({ suggestions: 0, placeDetails: 0, geocoding: 0, routes: 0 });

/**
 * Every request to Google Maps Platform goes through here, so that the key stays on the server
 * and none is made beyond the day's limit. The counts are this process's own and start again with it:
 * the quotas in Google Cloud are what really caps the bill.
 */
@Injectable()
export class GoogleMapsService {
  private readonly logger = new Logger(GoogleMapsService.name);
  private day = today();
  private counts = none();

  constructor(@Inject(ENV) private readonly env: Env) {}

  get isAvailable(): boolean {
    return this.env.MAPS_PROVIDER === 'google';
  }

  get dailyLimit(): number {
    return this.env.GOOGLE_MAPS_DAILY_LIMIT;
  }

  get usage(): MapsUsage {
    this.turnDay();
    return { ...this.counts };
  }

  /** Throws when Google cannot be asked or its answer makes no sense. Already logged. */
  async ask<T extends z.ZodType>(api: GoogleApi, schema: T, url: string, init: RequestInit = {}): Promise<z.output<T>> {
    try {
      this.count(api);
      const target = new URL(url);
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) };
      // The Geocoding API reads its key only from the address.
      if (api === 'geocoding') target.searchParams.set('key', this.env.GOOGLE_MAPS_API_KEY ?? '');
      else headers['X-Goog-Api-Key'] = this.env.GOOGLE_MAPS_API_KEY ?? '';
      const res = await fetch(target.toString(), { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`Google answered ${res.status}`);
      return schema.parse(await res.json());
    } catch (error) {
      // Never the request itself: it holds the key and somebody's address.
      const reason = error instanceof z.ZodError ? 'unexpected answer' : error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Google Maps ${api} failed: ${reason}`);
      throw new Error(reason, { cause: 'google-maps' });
    }
  }

  private count(api: GoogleApi): void {
    if (!this.isAvailable) throw new Error('no maps provider is connected');
    this.turnDay();
    if (this.counts[api] >= this.dailyLimit) throw new Error("the day's limit is reached");
    this.counts[api] += 1;
    if (this.counts[api] === Math.ceil(this.dailyLimit * WARN_AT)) this.logger.warn(`Google Maps ${api}: ${this.counts[api]} of ${this.dailyLimit} requests used today`);
  }

  private turnDay(): void {
    const now = today();
    if (now === this.day) return;
    this.logger.log(`Google Maps requests on ${this.day}: ${JSON.stringify(this.counts)}`);
    this.day = now;
    this.counts = none();
  }
}
