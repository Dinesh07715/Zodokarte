import { ConflictException, Injectable } from '@nestjs/common';
import { SignInMethods } from '../auth/sign-in-methods.service.js';
import { CUSTOMER_SIGN_IN } from '../bookings/booking-rules.js';
import { DeliveryService } from '../delivery/delivery.service.js';
import { isConfigured } from '../delivery/delivery-rules.js';
import { RoadDistanceService } from '../delivery/road-distance.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService, type AllSettings } from '../settings/settings.service.js';
import { publicProduct } from '../snacks/snacks.service.js';

export type OrderingSettings = AllSettings & { 'snacks.cancellationPolicy': string };

/** Snack ordering opens only when the owner has switched it on and nothing it needs is missing. */
@Injectable()
export class OrderingGate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly delivery: DeliveryService,
    private readonly distances: RoadDistanceService,
    private readonly signIn: SignInMethods,
  ) {}

  async missing(settings: AllSettings): Promise<string[]> {
    const [products, zones, hasDistances, canSignIn] = await Promise.all([
      this.prisma.product.count({ where: publicProduct }),
      this.delivery.activeZones(),
      this.distances.isAvailable(),
      this.signIn.isPossible(),
    ]);
    const missing: string[] = [];
    if (settings['snacks.cancellationPolicy'] === null) missing.push('snacks.cancellationPolicy');
    if (products === 0) missing.push('publishedProduct');
    if (!zones.some((zone) => isConfigured(zone, settings['snacks.delivery']))) missing.push('deliveryCharges');
    if (!hasDistances) missing.push('roadDistances');
    if (!canSignIn) missing.push(CUSTOMER_SIGN_IN);
    return missing;
  }

  async isOpen(): Promise<boolean> {
    const settings = await this.settings.getAll();
    return settings['snacks.onlineOrderingEnabled'] && (await this.missing(settings)).length === 0;
  }

  async assertOpen(): Promise<OrderingSettings> {
    const settings = await this.settings.getAll();
    if (!settings['snacks.onlineOrderingEnabled'] || (await this.missing(settings)).length > 0) {
      throw new ConflictException({ code: 'ORDERING_CLOSED', message: 'Online ordering is not open at the moment. Please contact us to order.' });
    }
    return settings as OrderingSettings;
  }
}
