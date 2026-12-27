import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { money } from '../common/response.js';
import { isConfigured } from '../delivery/delivery-rules.js';
import type { DeliveryZone } from '../generated/prisma/client.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminDeliveryResponse, AdminZoneResponse, SavePincodeDto, SaveZoneDto } from './admin-delivery.controller.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';

const toZone = (zone: DeliveryZone): AdminZoneResponse => ({
  id: zone.id,
  name: zone.name,
  minKm: zone.minKm.toNumber(),
  maxKm: zone.maxKm?.toNumber() ?? null,
  allowedPackaging: zone.allowedPackaging,
  baseCharge: zone.baseCharge && money(zone.baseCharge),
  perKmCharge: money(zone.perKmCharge),
  freeAboveAmount: zone.freeAboveAmount && money(zone.freeAboveAmount),
  minOrderAmount: zone.minOrderAmount && money(zone.minOrderAmount),
  isActive: zone.isActive,
  isPending: !isConfigured(zone),
});

@Injectable()
export class AdminDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly maps: GoogleMapsService,
    private readonly settings: SettingsService,
  ) {}

  async get(): Promise<AdminDeliveryResponse> {
    const [zones, pincodes, kitchen] = await Promise.all([
      this.prisma.deliveryZone.findMany({ orderBy: { minKm: 'asc' } }),
      this.prisma.deliveryPincode.findMany({ orderBy: { pincode: 'asc' } }),
      this.settings.get('business.kitchenLocation'),
    ]);
    return {
      maps: { isConnected: this.maps.isAvailable, hasKitchen: kitchen !== null, dailyLimit: this.maps.dailyLimit, usage: this.maps.usage },
      zones: zones.map(toZone),
      pincodes: pincodes.map((p) => ({ pincode: p.pincode, distanceKm: p.distanceKm.toNumber(), note: p.note ?? undefined })),
    };
  }

  /** All zones together, nearest first. Each starts where the one before ends, so there are no gaps or overlaps. */
  async saveZones(actor: AuthUser, zones: SaveZoneDto[]): Promise<AdminDeliveryResponse> {
    const { zones: before } = await this.get();
    const ids = new Set(zones.map((z) => z.id));
    if (ids.size !== before.length || before.some((z) => !ids.has(z.id))) {
      throw new BadRequestException({ code: 'ZONES_CHANGED', message: 'Send every delivery zone exactly once.' });
    }
    let minKm = 0;
    const rows = zones.map(({ id, maxKm, ...zone }, i) => {
      const isLast = i === zones.length - 1;
      if (maxKm === null ? !isLast : maxKm <= minKm) {
        throw new BadRequestException({ code: 'ZONE_LIMITS', message: 'Each zone must reach further than the one before. Only the last may have no limit.' });
      }
      const row = { id, data: { ...zone, minKm, maxKm } };
      minKm = maxKm ?? minKm;
      return row;
    });
    await this.prisma.$transaction(async (tx) => {
      // The database forbids overlaps between active zones, even for a moment.
      await tx.deliveryZone.updateMany({ data: { isActive: false } });
      for (const { id, data } of rows) await tx.deliveryZone.update({ where: { id }, data });
      const after = await tx.deliveryZone.findMany({ orderBy: { minKm: 'asc' } });
      await this.audit.record(tx, actor, { action: 'delivery.zones_changed', entityType: 'delivery', entityId: 'zones', before, after: after.map(toZone) });
    });
    return this.get();
  }

  async savePincode(actor: AuthUser, pincode: string, { distanceKm, note = null }: Omit<SavePincodeDto, 'note'> & { note?: string | null }): Promise<AdminDeliveryResponse> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.deliveryPincode.findUnique({ where: { pincode } });
      const after = await tx.deliveryPincode.upsert({ where: { pincode }, create: { pincode, distanceKm, note }, update: { distanceKm, note } });
      await this.audit.record(tx, actor, { action: 'delivery.pincode_saved', entityType: 'delivery', entityId: pincode, before, after });
    });
    return this.get();
  }

  async removePincode(actor: AuthUser, pincode: string): Promise<AdminDeliveryResponse> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.deliveryPincode.delete({ where: { pincode } });
      await this.audit.record(tx, actor, { action: 'delivery.pincode_removed', entityType: 'delivery', entityId: pincode, before });
    });
    return this.get();
  }
}
