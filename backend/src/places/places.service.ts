import { HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { Point } from '../common/point.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { PlaceAtResponse, PlaceResponse, SuggestionResponse } from './places.dto.js';

const PLACES = 'https://places.googleapis.com/v1';
const GEOCODING = 'https://maps.googleapis.com/maps/api/geocode/json';
const HOUR = 3_600_000;
const REMEMBER_AT_MOST = 5000;
/** Far more than anyone types, far less than a script would like. */
export const LOOKUPS_PER_HOUR = 300;
/** Metres. Further away, the name and number are a neighbour's. The street, area and PIN code still help. */
const SAME_BUILDING = 20;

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
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  types: z.array(z.string()).default([]),
});
type GooglePlace = z.output<typeof placeResponse>;

/** The Geocoding API's older spelling of the same things. It answers 200 also when it refuses, and says so inside. */
const geocodingResponse = z.object({
  status: z.enum(['OK', 'ZERO_RESULTS']),
  results: z.array(
    z
      .object({
        place_id: z.string(),
        formatted_address: z.string().default(''),
        address_components: z.array(z.object({ long_name: z.string().default(''), types: z.array(z.string()).default([]) })).default([]),
        geometry: z.object({ location: z.object({ lat: z.number(), lng: z.number() }) }),
        types: z.array(z.string()).default([]),
      })
      .transform((r) => ({
        id: r.place_id,
        formattedAddress: r.formatted_address,
        addressComponents: r.address_components.map((c) => ({ longText: c.long_name, types: c.types })),
        location: { latitude: r.geometry.location.lat, longitude: r.geometry.location.lng },
        types: r.types,
      })),
  ),
});

const NAMED = ['establishment', 'point_of_interest', 'premise', 'subpremise'];
/** How much of the map to show, by the first of these that a place is. Below 15 it is an area, whose middle is nobody's entrance. */
const ZOOM: [type: string, zoom: number][] = [
  ['country', 5],
  ['administrative_area_level_1', 7],
  ['administrative_area_level_2', 10],
  ['administrative_area_level_3', 10],
  ['locality', 12],
  ['postal_code', 14],
  ['sublocality', 14],
  ['neighborhood', 14],
  ['route', 16],
];
/** "FCXR+2P": where nobody has written down an address, Google makes one up. */
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,3}\b\s*/;

const partOf = ({ addressComponents }: GooglePlace, ...types: string[]) => {
  for (const type of types) {
    const found = addressComponents.find((c) => c.types.includes(type))?.longText;
    if (found) return found;
  }
  return null;
};
const pincodeOf = (place: GooglePlace) => {
  const digits = partOf(place, 'postal_code')?.replace(/\s/g, '') ?? '';
  return /^[1-9]\d{5}$/.test(digits) ? digits : null;
};

/** Google's address parts as our form fields. What Google does not know stays null and is typed by the customer. */
export function readPlace(place: GooglePlace): PlaceResponse {
  const { id, formattedAddress, location, types } = place;
  const city = partOf(place, 'locality', 'postal_town', 'administrative_area_level_3', 'administrative_area_level_2');
  const state = partOf(place, 'administrative_area_level_1');
  const pincode = pincodeOf(place);
  // The city, state, PIN code and country have fields of their own.
  const parts = formattedAddress.replace(PLUS_CODE, '').split(',').map((p) => p.trim()).filter(Boolean);
  const isRepeated = (p: string) => p === 'India' || p === city || p === state || (pincode !== null && p.replace(/\s/g, '').endsWith(pincode));
  while (parts.length > 0 && isRepeated(parts.at(-1)!)) parts.pop();
  return {
    placeId: id,
    formattedAddress,
    addressLine: parts.join(', '),
    locality: partOf(place, 'sublocality_level_1', 'sublocality', 'neighborhood'),
    city,
    state,
    pincode,
    ...location,
    zoom: ZOOM.find(([type]) => types.includes(type))?.[1] ?? 17,
  };
}

/** Metres in a straight line. Only to say how near an address is to a pin: delivery always goes by road. */
function apart(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.round(Math.hypot(x, y) * 6_371_000);
}

/** Addresses in India: while typing, and at a point on the map. The key stays on the server. */
@Injectable()
export class PlacesService {
  /** PIN codes of places just chosen, so that checking them again costs nothing. */
  private readonly pincodes = new Map<string, { pincode: string | null; until: number }>();
  /** The same for points, with their whole address. */
  private readonly points = new Map<string, { found: PlaceAtResponse | null; until: number }>();
  private readonly lookups = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly settings: SettingsService,
    private readonly maps: GoogleMapsService,
  ) {}

  get isAvailable(): boolean {
    return this.maps.isAvailable;
  }

  /** `near`: where the customer's device is, if they have said so. It orders the answers and leaves none out. */
  async suggest(visitor: string, input: string, session: string, near?: Point): Promise<SuggestionResponse[]> {
    this.countLookup(visitor);
    // Without either, Google would favour wherever this server stands.
    const center = near ?? (await this.settings.get('business.kitchenLocation'));
    const answer = await this.ask(() =>
      this.maps.ask('suggestions', suggestionsResponse, `${PLACES}/places:autocomplete`, {
        method: 'POST',
        headers: { 'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.types,suggestions.placePrediction.structuredFormat' },
        body: JSON.stringify({ input, sessionToken: session, includedRegionCodes: ['in'], languageCode: 'en', regionCode: 'in', ...(center && { locationBias: { circle: { center, radius: 50_000 } } }) }),
      }),
    );
    return answer.suggestions.flatMap(({ placePrediction: p }) =>
      p ? [{ placeId: p.placeId, title: p.structuredFormat.mainText.text, detail: p.structuredFormat.secondaryText.text, isNamed: p.types.some((type) => NAMED.includes(type)) }] : [],
    );
  }

  async choose(visitor: string, placeId: string, session: string): Promise<PlaceResponse> {
    this.countLookup(visitor);
    return this.ask(() => this.describe(placeId, session));
  }

  /** The address nearest to a point, or null where Google knows none. */
  async at(visitor: string, point: Point): Promise<PlaceAtResponse | null> {
    this.countLookup(visitor);
    return this.ask(() => this.lookUp(point));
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

  /** null also when nobody can tell. */
  async pincodeAt(point: Point): Promise<string | null> {
    try {
      return (await this.lookUp(point))?.place.pincode ?? null;
    } catch {
      return null; // Already logged.
    }
  }

  private async describe(placeId: string, session?: string): Promise<PlaceResponse> {
    const query = new URLSearchParams({ languageCode: 'en', regionCode: 'in', ...(session && { sessionToken: session }) });
    // Only fields of Google's cheapest kind of answer.
    const place = readPlace(
      await this.maps.ask('placeDetails', placeResponse, `${PLACES}/places/${encodeURIComponent(placeId)}?${query.toString()}`, { headers: { 'X-Goog-FieldMask': 'id,formattedAddress,addressComponents,location,types' } }),
    );
    if (this.pincodes.size >= REMEMBER_AT_MOST) this.pincodes.clear();
    this.pincodes.set(placeId, { pincode: place.pincode, until: Date.now() + HOUR });
    return place;
  }

  private async lookUp(point: Point): Promise<PlaceAtResponse | null> {
    const latlng = `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
    const known = this.points.get(latlng);
    if (known && known.until > Date.now()) return known.found;
    const { results } = await this.maps.ask('geocoding', geocodingResponse, `${GEOCODING}?${new URLSearchParams({ latlng, language: 'en', region: 'in' }).toString()}`);
    const nearest = results.find((r) => !r.types.includes('plus_code'));
    let found: PlaceAtResponse | null = null;
    if (nearest) {
      const distance = apart(point, nearest.location);
      const place = readPlace(nearest);
      const addressLine = distance > SAME_BUILDING ? [...new Set(['route', 'sublocality_level_2', 'sublocality_level_1', 'neighborhood'].map((type) => partOf(nearest, type)))].filter(Boolean).join(', ') : place.addressLine;
      const pincode = place.pincode ?? results.map(pincodeOf).find((p) => p !== null) ?? null;
      // The point stays exactly where the customer put it.
      found = { place: { ...place, addressLine, pincode, latitude: point.latitude, longitude: point.longitude }, distance };
    }
    if (this.points.size >= REMEMBER_AT_MOST) this.points.clear();
    this.points.set(latlng, { found, until: Date.now() + HOUR });
    return found;
  }

  private async ask<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw new ServiceUnavailableException({ code: 'PLACES_UNAVAILABLE', message: 'Address suggestions are not available right now. Please type your address.' });
    }
  }

  private countLookup(visitor: string): void {
    const now = Date.now();
    const seen = this.lookups.get(visitor);
    if (!seen || seen.until <= now) {
      if (this.lookups.size >= REMEMBER_AT_MOST) this.lookups.clear();
      this.lookups.set(visitor, { count: 1, until: now + HOUR });
    } else if (++seen.count > LOOKUPS_PER_HOUR) {
      throw new HttpException({ code: 'TOO_MANY_LOOKUPS', message: 'Too many address searches. Please type your address.' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
