import { Injectable } from '@nestjs/common';
import type { DeliveryZone, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isConfigured, zoneFor, type ConfiguredZone } from './delivery-rules.js';
import { RoadDistanceService } from './road-distance.service.js';

export type Destination = { pincode: string } & (
  | { status: 'DISTANCE_UNKNOWN' }
  | { status: 'OUT_OF_RANGE'; km: Prisma.Decimal }
  | { status: 'NOT_CONFIGURED'; km: Prisma.Decimal; zone: DeliveryZone }
  | { status: 'READY'; km: Prisma.Decimal; zone: ConfiguredZone }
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

  async locate(pincode: string, placeId?: string | null): Promise<Destination> {
    const km = await this.distances.find(pincode, placeId);
    if (!km) return { pincode, status: 'DISTANCE_UNKNOWN' };
    const zone = zoneFor(await this.activeZones(), km);
    if (!zone) return { pincode, status: 'OUT_OF_RANGE', km };
    return isConfigured(zone) ? { pincode, status: 'READY', km, zone } : { pincode, status: 'NOT_CONFIGURED', km, zone };
  }
}
