import { Prisma, type DeliveryZone, type PackagingType } from '../generated/prisma/client.js';

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

/** Freshest first: an order uses the first kind that both the product and the distance allow. */
const PREFERENCE: PackagingType[] = ['FRESH', 'TRAVEL_SAFE', 'VACUUM_SEALED'];

/** Zones run from just above `minKm` up to and including `maxKm`: 30 km is still local. */
export function zoneFor(zones: DeliveryZone[], km: Decimal): DeliveryZone | undefined {
  return zones.find((zone) => zone.isActive && (km.gt(zone.minKm) || (km.isZero() && zone.minKm.isZero())) && (zone.maxKm === null || km.lte(zone.maxKm)));
}

export type ConfiguredZone = DeliveryZone & { baseCharge: Decimal; minOrderAmount: Decimal };

/** Until the owner has set both, there is no price to show and nothing can be ordered. */
export const isConfigured = (zone: DeliveryZone): zone is ConfiguredZone => zone.baseCharge !== null && zone.minOrderAmount !== null;

export function deliveryCharge(zone: ConfiguredZone, km: Decimal, subtotal: Decimal): Decimal {
  if (zone.freeAboveAmount && subtotal.gte(zone.freeAboveAmount)) return new Decimal(0);
  return zone.baseCharge.add(zone.perKmCharge.mul(km)).toDecimalPlaces(2);
}

/** undefined: this product cannot travel that far. */
export const packagingFor = (product: PackagingType[], zone: PackagingType[]): PackagingType | undefined =>
  PREFERENCE.find((kind) => product.includes(kind) && zone.includes(kind));
