import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const REMEMBER_MS = 60 * 60 * 1000;
const REMEMBER_AT_MOST = 5000;

type Point = { latitude: number; longitude: number };
type Target = { placeId: string } | { pincode: string };

const routesResponse = z.object({
  routes: z.array(z.object({ distanceMeters: z.int().min(0).default(0) })).default([]),
  geocodingResults: z.object({ destination: z.object({ type: z.array(z.string()).default([]) }).optional() }).optional(),
});

const geocoded = z.object({ results: z.array(z.object({ lat: z.number(), lon: z.number(), postcode: z.string().nullish(), result_type: z.string().nullish() })).default([]) });
const routed = z.object({ features: z.array(z.object({ properties: z.object({ distance: z.number().min(0) }) })).default([]) });

/**
 * Kilometres by road from the kitchen: to the exact place the customer chose if the maps
 * provider can route there, otherwise to the PIN code, by the owner's own figure or else
 * the provider's route. When nobody knows, the answer is `null`.
 * Never fall back to a straight line: it is always shorter, so it would promise fresh
 * food to places it cannot reach in time.
 */
@Injectable()
export class RoadDistanceService {
  private readonly logger = new Logger(RoadDistanceService.name);
  /** Spares paid lookups while a customer shops. Not stored: the provider's terms limit that. */
  private readonly recent = new Map<string, { km: Prisma.Decimal; until: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Whether any distance can be known at all. */
  async isAvailable(): Promise<boolean> {
    if (this.env.MAPS_PROVIDER !== 'none' && (await this.settings.get('business.kitchenLocation'))) return true;
    return (await this.prisma.deliveryPincode.count()) > 0;
  }

  /** `placeId` must already be known to lie in `pincode`: see PlacesService.isIn. */
  async find(pincode: string, placeId?: string | null): Promise<Prisma.Decimal | null> {
    const toPlace = placeId ? await this.route({ placeId }) : null;
    if (toPlace) return toPlace;
    const entered = await this.prisma.deliveryPincode.findUnique({ where: { pincode } });
    return entered ? entered.distanceKm : this.route({ pincode });
  }

  private async route(to: Target): Promise<Prisma.Decimal | null> {
    // Suggestions with a place id are Google's.
    if (this.env.MAPS_PROVIDER === 'none' || (this.env.MAPS_PROVIDER === 'geoapify' && 'placeId' in to)) return null;
    const kitchen = await this.settings.get('business.kitchenLocation');
    if (!kitchen) return null;

    const key = `${'placeId' in to ? to.placeId : to.pincode} ${kitchen.latitude} ${kitchen.longitude}`;
    const known = this.recent.get(key);
    if (known && known.until > Date.now()) return known.km;
    try {
      const km = 'pincode' in to && this.env.MAPS_PROVIDER === 'geoapify' ? await this.askGeoapify(kitchen, to.pincode) : await this.askGoogle(kitchen, to);
      if (km) {
        if (this.recent.size >= REMEMBER_AT_MOST) this.recent.clear();
        this.recent.set(key, { km, until: Date.now() + REMEMBER_MS });
      }
      return km;
    } catch (error) {
      this.logger.error(`Road distance lookup failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return null;
    }
  }

  /** Two steps: where the PIN code is, then the way there. */
  private async askGeoapify(kitchen: Point, pincode: string): Promise<Prisma.Decimal | null> {
    const get = async (path: string, params: Record<string, string>): Promise<unknown> => {
      const res = await fetch(`https://api.geoapify.com/v1/${path}?${new URLSearchParams({ ...params, apiKey: this.env.GEOAPIFY_API_KEY ?? '' }).toString()}`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`the provider answered ${res.status}`);
      return res.json();
    };
    const { results } = geocoded.parse(await get('geocode/search', { text: `${pincode}, India`, type: 'postcode', filter: 'countrycode:in', format: 'json' }));
    // An unknown PIN code may be matched to something else entirely.
    const there = results.find((r) => r.result_type === 'postcode' && r.postcode?.replace(/\s/g, '') === pincode);
    if (!there) return null;
    const { features } = routed.parse(await get('routing', { waypoints: `${kitchen.latitude},${kitchen.longitude}|${there.lat},${there.lon}`, mode: 'drive' }));
    return features[0] ? new Prisma.Decimal(features[0].properties.distance).div(1000).toDecimalPlaces(2) : null;
  }

  private async askGoogle(kitchen: Point, to: Target): Promise<Prisma.Decimal | null> {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.env.GOOGLE_MAPS_API_KEY ?? '',
        'X-Goog-FieldMask': 'routes.distanceMeters,geocodingResults.destination.type',
      },
      body: JSON.stringify({
        origin: { location: { latLng: kitchen } },
        destination: 'placeId' in to ? to : { address: `${to.pincode}, India` },
        travelMode: 'DRIVE',
        regionCode: 'IN',
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`the provider answered ${res.status}`);
    const { routes, geocodingResults } = routesResponse.parse(await res.json());
    // An unknown PIN code may be matched to something else entirely.
    if (!routes[0] || ('pincode' in to && !geocodingResults?.destination?.type.includes('postal_code'))) return null;
    return new Prisma.Decimal(routes[0].distanceMeters).div(1000).toDecimalPlaces(2);
  }
}
