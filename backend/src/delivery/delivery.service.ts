import { Injectable } from '@nestjs/common';
import type { DeliveryZone, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isConfigured, zoneFor, type ConfiguredZone } from './delivery-rules.js';
import { RoadDistanceService } from './road-distance.service.js';

/** `km` is what orders are priced by and keep: two decimals. */
type Known = { km: Prisma.Decimal; metres: number };
export type Destination = { pincode: string } & (
  /** isTemporary: Google could not be asked, so trying again may help. */
  | { status: 'DISTANCE_UNKNOWN'; isTemporary: boolean }
  | ({ status: 'OUT_OF_RANGE' } & Known)
  | ({ status: 'NOT_CONFIGURED'; zone: DeliveryZone } & Known)
  | ({ status: 'READY'; zone: ConfiguredZone } & Known)
);

@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly distances: RoadDistanceService,
  ) {}

  activeZones(): Promise<DeliveryZone[]> {
    return this.prisma.deliveryZone.findMany({ where: { isActive: true }, orderBy: { minKm: 'asc' } });
  }

  /** `place`: see RoadDistanceService.find. */
  async locate(pincode: string, place?: string | null): Promise<Destination> {
    const found = await this.distances.find(pincode, place);
    if (!found.km) return { pincode, status: 'DISTANCE_UNKNOWN', isTemporary: found.isTemporary };
    const km = found.km.toDecimalPlaces(2);
    const metres = found.km.mul(1000).round().toNumber();
    const zone = zoneFor(await this.activeZones(), km);
    if (!zone) return { pincode, status: 'OUT_OF_RANGE', km, metres };
    return isConfigured(zone) ? { pincode, status: 'READY', km, metres, zone } : { pincode, status: 'NOT_CONFIGURED', km, metres, zone };
  }
}
