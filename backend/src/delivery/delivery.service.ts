import { Injectable } from '@nestjs/common';
import type { DeliveryZone, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { bandFor, earlierCharge, isConfigured, tariffCharge, toDecimalBand, zoneFor, type EarlierBand, type OpenZone } from './delivery-rules.js';
import { RoadDistanceService } from './road-distance.service.js';

/** `km` is what orders are priced by and keep: two decimals. */
type Known = { km: Prisma.Decimal; metres: number };
/** Where snacks go. */
export type Destination = { pincode: string } & (
  /** isTemporary: Google could not be asked, so trying again may help. */
  | { status: 'DISTANCE_UNKNOWN'; isTemporary: boolean }
  | ({ status: 'OUT_OF_RANGE' } & Known)
  | ({ status: 'NOT_CONFIGURED'; zone: DeliveryZone } & Known)
  | ({ status: 'READY'; zone: OpenZone; charge: Prisma.Decimal } & Known)
);
/** Where catering goes. A charge of null is not known, and never means free. */
export interface EventDelivery {
  km: Prisma.Decimal | null;
  charge: Prisma.Decimal | null;
}

/** Catering and snacks share only the road and its length. Their charges and how far they go are set apart. */
@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly distances: RoadDistanceService,
    private readonly settings: SettingsService,
  ) {}

  activeZones(): Promise<DeliveryZone[]> {
    return this.prisma.deliveryZone.findMany({ where: { isActive: true }, orderBy: { minKm: 'asc' } });
  }

  /** For snacks. `place`: see RoadDistanceService.find. */
  async locate(pincode: string, place?: string | null): Promise<Destination> {
    const found = await this.distances.find(pincode, place);
    if (!found.km) return { pincode, status: 'DISTANCE_UNKNOWN', isTemporary: found.isTemporary };
    const km = found.km.toDecimalPlaces(2);
    const known = { pincode, km, metres: found.km.mul(1000).round().toNumber() };
    const zone = zoneFor(await this.activeZones(), km);
    if (!zone) return { ...known, status: 'OUT_OF_RANGE' };
    const tariff = await this.settings.get('snacks.delivery');
    const charge = tariff ? tariffCharge(tariff, km) : earlierCharge(zone, km);
    return charge && isConfigured(zone, tariff) ? { ...known, status: 'READY', zone, charge } : { ...known, status: 'NOT_CONFIGURED', zone };
  }

  /** For catering, wherever the owner travels: the zones for snacks do not matter. */
  async locateEvent(pincode: string, place?: string | null): Promise<EventDelivery> {
    const found = await this.distances.find(pincode, place);
    if (!found.km) return { km: null, charge: null };
    const km = found.km.toDecimalPlaces(2);
    const { 'catering.delivery': tariff, 'catering.maxDistanceKm': farthest } = await this.settings.getAll();
    if (farthest !== null && found.km.gt(farthest)) return { km, charge: null };
    if (tariff) return { km, charge: tariffCharge(tariff, km) };
    const band = bandFor(await this.earlierCateringBands(), km);
    return { km, charge: band ? earlierCharge(band, km) : null };
  }

  /** What catering was charged by before it had its own tariff: as kept when the zones for snacks changed, or else those zones. */
  async earlierCateringBands(): Promise<EarlierBand[]> {
    const kept = await this.settings.get('catering.earlierDelivery');
    return kept ? kept.map(toDecimalBand) : this.activeZones();
  }
}
