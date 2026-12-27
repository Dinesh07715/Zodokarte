import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { readGeo, type Point } from '../common/point.js';
import { Prisma } from '../generated/prisma/client.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import { PlacesService } from '../places/places.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const REMEMBER_MS = 60 * 60 * 1000;
const REMEMBER_AT_MOST = 5000;

type Target = Point | { placeId: string } | { pincode: string };
/** `km` is exact to the metre. `isTemporary`: Google could not be asked, so trying again may help. */
export type RoadDistance = { km: Prisma.Decimal } | { km: null; isTemporary: boolean };
const UNKNOWN: RoadDistance = { km: null, isTemporary: false };
const FAILED: RoadDistance = { km: null, isTemporary: true };

const routesResponse = z.object({
  // Google leaves out a distance of 0.
  routes: z.array(z.object({ distanceMeters: z.int().min(0).default(0) })).default([]),
  geocodingResults: z.object({ destination: z.object({ type: z.array(z.string()).default([]) }).optional() }).optional(),
});

/**
 * Kilometres by road from the kitchen: to the exact point or place the customer chose if Google
 * can route there, otherwise to the PIN code, by the owner's own figure or else Google's route.
 * Never fall back to a straight line: it is always shorter, so it would promise fresh
 * food to places it cannot reach in time.
 */
@Injectable()
export class RoadDistanceService {
  /** Spares paid lookups while a customer shops. Not stored: Google's terms limit that. */
  private readonly recent = new Map<string, { km: Prisma.Decimal; until: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly maps: GoogleMapsService,
    private readonly places: PlacesService,
  ) {}

  /** Whether any distance can be known at all. */
  async isAvailable(): Promise<boolean> {
    if (this.maps.isAvailable && (await this.settings.get('business.kitchenLocation'))) return true;
    return (await this.prisma.deliveryPincode.count()) > 0;
  }

  /** `place`: a point (see toGeo), or an identifier already known to lie in `pincode` (see PlacesService.isIn). */
  async find(pincode: string, place?: string | null): Promise<RoadDistance> {
    const point = readGeo(place);
    if (point) return this.toPoint(point, pincode);
    const toPlace = place ? await this.route({ placeId: place }) : UNKNOWN;
    return toPlace.km ? toPlace : this.toPincode(pincode);
  }

  private async toPoint(point: Point, pincode: string): Promise<RoadDistance> {
    const direct = await this.route(point);
    if (!direct.km) return direct.isTemporary ? this.toPincode(pincode) : UNKNOWN;
    if ((await this.places.pincodeAt(point)) === pincode) return direct;
    // The browser sends the point, so one that does not fit the PIN code must never make delivery cheaper.
    const byPincode = await this.toPincode(pincode);
    return byPincode.km?.lt(direct.km) ? direct : byPincode;
  }

  private async toPincode(pincode: string): Promise<RoadDistance> {
    const entered = await this.prisma.deliveryPincode.findUnique({ where: { pincode } });
    return entered ? { km: entered.distanceKm } : this.route({ pincode });
  }

  private async route(to: Target): Promise<RoadDistance> {
    const kitchen = await this.settings.get('business.kitchenLocation');
    if (!kitchen) return UNKNOWN;
    // Not temporary for a PIN code nobody has entered, but a point then goes by its PIN code.
    if (!this.maps.isAvailable) return 'pincode' in to ? UNKNOWN : FAILED;

    const key = JSON.stringify([to, kitchen]);
    const known = this.recent.get(key);
    if (known && known.until > Date.now()) return { km: known.km };
    try {
      const km = await this.askGoogle(kitchen, to);
      if (!km) return UNKNOWN;
      if (this.recent.size >= REMEMBER_AT_MOST) this.recent.clear();
      this.recent.set(key, { km, until: Date.now() + REMEMBER_MS });
      return { km };
    } catch {
      return FAILED; // Already logged.
    }
  }

  private async askGoogle(kitchen: Point, to: Target): Promise<Prisma.Decimal | null> {
    const { routes, geocodingResults } = await this.maps.ask('routes', routesResponse, 'https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: { 'X-Goog-FieldMask': 'routes.distanceMeters,geocodingResults.destination.type' },
      body: JSON.stringify({
        origin: { location: { latLng: kitchen } },
        destination: 'placeId' in to ? to : 'pincode' in to ? { address: `${to.pincode}, India` } : { location: { latLng: to } },
        travelMode: 'DRIVE',
        regionCode: 'IN',
      }),
    });
    // An unknown PIN code may be matched to something else entirely.
    if (!routes[0] || ('pincode' in to && !geocodingResults?.destination?.type.includes('postal_code'))) return null;
    return new Prisma.Decimal(routes[0].distanceMeters).div(1000);
  }
}
