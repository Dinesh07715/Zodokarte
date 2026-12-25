import { HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { SettingsService } from '../settings/settings.service.js';
import type { PlaceResponse, SuggestionResponse } from './places.dto.js';

const BASE = 'https://places.googleapis.com/v1';
const HOUR = 3_600_000;
const REMEMBER_AT_MOST = 5000;
/** Far more than anyone types, far less than a script would like. */
export const LOOKUPS_PER_HOUR = 300;

const text = z.object({ text: z.string().default('') }).default({ text: '' });
const suggestionsResponse = z.object({
  suggestions: z
    .array(z.object({ placePrediction: z.object({ placeId: z.string(), types: z.array(z.string()).default([]), structuredFormat: z.object({ mainText: text, secondaryText: text }) }).optional() }))
    .default([]),
});
const placeResponse = z.object({
  id: z.string(),
  formattedAddress: z.string().default(''),
  addressComponents: z.array(z.object({ longText: z.string().default(''), types: z.array(z.string()).default([]) })).default([]),
});

const NAMED = ['establishment', 'point_of_interest', 'premise', 'subpremise'];

/** Google's address parts as our form fields. What Google does not know stays null and is typed by the customer. */
export function readPlace({ id, formattedAddress, addressComponents }: z.output<typeof placeResponse>): PlaceResponse {
  const part = (...types: string[]) => {
    for (const type of types) {
      const found = addressComponents.find((c) => c.types.includes(type))?.longText;
      if (found) return found;
    }
    return null;
  };
  const city = part('locality', 'postal_town', 'administrative_area_level_3', 'administrative_area_level_2');
  const state = part('administrative_area_level_1');
  const digits = part('postal_code')?.replace(/\s/g, '') ?? '';
  const pincode = /^[1-9]\d{5}$/.test(digits) ? digits : null;
  // The city, state, PIN code and country have fields of their own.
  const parts = formattedAddress.split(',').map((p) => p.trim());
  const isRepeated = (p: string) => p === 'India' || p === city || p === state || (pincode !== null && p.replace(/\s/g, '').endsWith(pincode));
  while (parts.length > 0 && isRepeated(parts.at(-1)!)) parts.pop();
  return { placeId: id, formattedAddress, addressLine: parts.join(', '), locality: part('sublocality_level_1', 'sublocality', 'neighborhood'), city, state, pincode };
}

/** Address suggestions while typing. The key stays on the server, and only signed-in customers get here. */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);
  /** PIN codes of places just chosen, so that checking them again costs nothing. */
  private readonly pincodes = new Map<string, { pincode: string | null; until: number }>();
  private readonly lookups = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  get isAvailable(): boolean {
    return this.env.MAPS_PROVIDER === 'google';
  }

  async suggest(userId: string, input: string, session: string): Promise<SuggestionResponse[]> {
    this.countLookup(userId);
    const kitchen = await this.settings.get('business.kitchenLocation');
    const answer = await this.ask('suggestions', suggestionsResponse, '/places:autocomplete', {
      method: 'POST',
      headers: { 'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.types,suggestions.placePrediction.structuredFormat' },
      body: JSON.stringify({
        input,
        sessionToken: session,
        includedRegionCodes: ['in'],
        languageCode: 'en',
        regionCode: 'in',
        ...(kitchen && { locationBias: { circle: { center: kitchen, radius: 50_000 } } }),
      }),
    });
    return answer.suggestions.flatMap(({ placePrediction: p }) =>
      p ? [{ placeId: p.placeId, title: p.structuredFormat.mainText.text, detail: p.structuredFormat.secondaryText.text, isNamed: p.types.some((type) => NAMED.includes(type)) }] : [],
    );
  }

  async choose(userId: string, placeId: string, session: string): Promise<PlaceResponse> {
    this.countLookup(userId);
    return this.describe(placeId, session);
  }

  /** Whether a place lies in a PIN code. `false` also when nobody can tell. */
  async isIn(placeId: string, pincode: string): Promise<boolean> {
    if (!this.isAvailable) return false;
    const known = this.pincodes.get(placeId);
    if (known && known.until > Date.now()) return known.pincode === pincode;
    try {
      return (await this.describe(placeId)).pincode === pincode;
    } catch {
      return false; // Already logged.
    }
  }

  private async describe(placeId: string, session?: string): Promise<PlaceResponse> {
    const query = new URLSearchParams({ languageCode: 'en', regionCode: 'in', ...(session && { sessionToken: session }) });
    const place = readPlace(
      await this.ask('details', placeResponse, `/places/${encodeURIComponent(placeId)}?${query.toString()}`, { headers: { 'X-Goog-FieldMask': 'id,formattedAddress,addressComponents' } }),
    );
    if (this.pincodes.size >= REMEMBER_AT_MOST) this.pincodes.clear();
    this.pincodes.set(placeId, { pincode: place.pincode, until: Date.now() + HOUR });
    return place;
  }

  private async ask<T extends z.ZodType>(what: string, schema: T, path: string, init: RequestInit): Promise<z.output<T>> {
    const unavailable = () => new ServiceUnavailableException({ code: 'PLACES_UNAVAILABLE', message: 'Address suggestions are not available right now. Please type your address.' });
    if (!this.isAvailable) throw unavailable();
    try {
      const res = await fetch(BASE + path, {
        ...init,
        headers: { ...init.headers, 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.env.GOOGLE_MAPS_API_KEY ?? '' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`the provider answered ${res.status}`);
      return schema.parse(await res.json());
    } catch (error) {
      // Never the request itself: it holds the key and somebody's address.
      this.logger.error(`Address ${what} failed: ${error instanceof z.ZodError ? 'unexpected answer' : error instanceof Error ? error.message : 'unknown error'}`);
      throw unavailable();
    }
  }

  private countLookup(userId: string): void {
    const now = Date.now();
    const seen = this.lookups.get(userId);
    if (!seen || seen.until <= now) {
      if (this.lookups.size >= REMEMBER_AT_MOST) this.lookups.clear();
      this.lookups.set(userId, { count: 1, until: now + HOUR });
    } else if (++seen.count > LOOKUPS_PER_HOUR) {
      throw new HttpException({ code: 'TOO_MANY_LOOKUPS', message: 'Too many address searches. Please type your address.' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
