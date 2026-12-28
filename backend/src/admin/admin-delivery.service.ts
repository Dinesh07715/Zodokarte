import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { money } from '../common/response.js';
import { isConfigured, isPriced, type EarlierBand, type Tariff } from '../delivery/delivery-rules.js';
import { DeliveryService } from '../delivery/delivery.service.js';
import type { DeliveryZone } from '../generated/prisma/client.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminDeliveryResponse, AdminZoneResponse, SavePincodeDto, SaveZoneDto, TariffDto } from './admin-delivery.controller.js';
import { SETTINGS } from '../settings/settings.registry.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';

const toEarlier = (band: EarlierBand) => ({ minKm: band.minKm.toNumber(), maxKm: band.maxKm?.toNumber() ?? null, baseCharge: band.baseCharge && money(band.baseCharge), perKmCharge: money(band.perKmCharge) });

const toZone = (zone: DeliveryZone, tariff: Tariff | null): AdminZoneResponse => ({
  id: zone.id,
  name: zone.name,
  minKm: zone.minKm.toNumber(),
  maxKm: zone.maxKm?.toNumber() ?? null,
  allowedPackaging: zone.allowedPackaging,
  baseCharge: zone.baseCharge && money(zone.baseCharge),
  perKmCharge: money(zone.perKmCharge),
  freeAboveAmount: null,
  minOrderAmount: zone.minOrderAmount && money(zone.minOrderAmount),
  isActive: zone.isActive,
  isPending: !isConfigured(zone, tariff),
});

@Injectable()
export class AdminDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly maps: GoogleMapsService,
    private readonly settings: SettingsService,
    private readonly delivery: DeliveryService,
  ) {}

  async get(): Promise<AdminDeliveryResponse> {
    const [zones, pincodes, settings, earlierCatering] = await Promise.all([
      this.prisma.deliveryZone.findMany({ orderBy: { minKm: 'asc' } }),
      this.prisma.deliveryPincode.findMany({ orderBy: { pincode: 'asc' } }),
      this.settings.getAll(),
      this.delivery.earlierCateringBands(),
    ]);
    const { 'catering.delivery': catering, 'snacks.delivery': snacks } = settings;
    const earlier = (tariff: Tariff | null, bands: EarlierBand[]) => (tariff ? [] : bands.filter(isPriced).map(toEarlier));
    return {
      catering: { tariff: catering, earlier: earlier(catering, earlierCatering), maxDistanceKm: settings['catering.maxDistanceKm'] },
      snacks: { tariff: snacks, earlier: earlier(snacks, zones.filter((zone) => zone.isActive)) },
      maps: { isConnected: this.maps.isAvailable, hasKitchen: settings['business.kitchenLocation'] !== null, dailyLimit: this.maps.dailyLimit, usage: this.maps.usage },
      zones: zones.map((zone) => toZone(zone, snacks)),
      pincodes: pincodes.map((p) => ({ pincode: p.pincode, distanceKm: p.distanceKm.toNumber(), note: p.note ?? undefined })),
    };
  }

  /** One category at a time: the other keeps its own. */
  async saveTariff(actor: AuthUser, category: 'catering' | 'snacks', dto: TariffDto): Promise<AdminDeliveryResponse> {
    const key = `${category}.delivery` as const;
    const parsed = SETTINGS[key].schema.safeParse({ ...dto });
    if (!parsed.success) throw new BadRequestException({ code: 'CHARGE_LIMITS', message: `${parsed.error.issues[0]!.message}.` });
    const value = parsed.data!;
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.businessSetting.findUnique({ where: { key } });
      await tx.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      await this.audit.record(tx, actor, { action: 'delivery.charges_changed', entityType: 'delivery', entityId: category, before: { value: before?.value ?? null }, after: { value } });
    });
    return this.get();
  }

  /** All zones for snacks together, nearest first. Each starts where the one before ends, so there are no gaps or overlaps. */
  async saveZones(actor: AuthUser, zones: SaveZoneDto[]): Promise<AdminDeliveryResponse> {
    const { zones: before, catering, snacks } = await this.get();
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
    // Catering still goes by the zones as they were. It must not notice that those for snacks change.
    const kept = catering.tariff ? null : (await this.delivery.earlierCateringBands()).map(toEarlier);
    await this.prisma.$transaction(async (tx) => {
      if (kept) await tx.businessSetting.upsert({ where: { key: 'catering.earlierDelivery' }, create: { key: 'catering.earlierDelivery', value: kept }, update: {} });
      // The database forbids overlaps between active zones, even for a moment.
      await tx.deliveryZone.updateMany({ data: { isActive: false } });
      for (const { id, data } of rows) await tx.deliveryZone.update({ where: { id }, data });
      const after = await tx.deliveryZone.findMany({ orderBy: { minKm: 'asc' } });
      await this.audit.record(tx, actor, { action: 'delivery.zones_changed', entityType: 'delivery', entityId: 'zones', before, after: after.map((zone) => toZone(zone, snacks.tariff)) });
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
