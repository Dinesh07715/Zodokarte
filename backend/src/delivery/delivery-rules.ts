import { Prisma, type DeliveryZone, type PackagingType } from '../generated/prisma/client.js';

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

/** Freshest first: an order uses the first kind that both the product and the distance allow. */
const PREFERENCE: PackagingType[] = ['FRESH', 'TRAVEL_SAFE', 'VACUUM_SEALED'];

/** Runs from just above `minKm` up to and including `maxKm`: 30 km is still local. */
type Band = Pick<DeliveryZone, 'minKm' | 'maxKm'>;
const reaches = (band: Band, km: Decimal) => (km.gt(band.minKm) || (km.isZero() && band.minKm.isZero())) && (band.maxKm === null || km.lte(band.maxKm));
export const bandFor = <T extends Band>(bands: T[], km: Decimal): T | undefined => bands.find((band) => reaches(band, km));
export const zoneFor = (zones: DeliveryZone[], km: Decimal): DeliveryZone | undefined => bandFor(zones.filter((zone) => zone.isActive), km);

/** What delivery costs in one category, catering or snacks. Neither ever reads the other's. */
export interface Tariff {
  minCharge: string;
  maxCharge: string;
  perKmCharge: string;
}
/** The kilometres at their price, never below the least nor above the most. */
export const tariffCharge = ({ minCharge, maxCharge, perKmCharge }: Tariff, km: Decimal): Decimal =>
  km.mul(perKmCharge).toDecimalPlaces(2).clampedTo(minCharge, maxCharge);

/**
 * Charges by distance band, from before each category had its own. They stay in force for a
 * category until the owner saves its tariff. Delivery is never free: 0 counts as not decided,
 * and `freeAboveAmount` is no longer read.
 */
export type EarlierBand = Pick<DeliveryZone, 'minKm' | 'maxKm' | 'baseCharge' | 'perKmCharge'>;
export function earlierCharge({ baseCharge, perKmCharge }: EarlierBand, km: Decimal): Decimal | null {
  const charge = baseCharge?.add(perKmCharge.mul(km)).toDecimalPlaces(2);
  return charge?.gt(0) ? charge : null;
}
export const isPriced = ({ baseCharge, perKmCharge }: EarlierBand): boolean => baseCharge !== null && (baseCharge.gt(0) || perKmCharge.gt(0));

export type OpenZone = DeliveryZone & { minOrderAmount: Decimal };
/** Until the owner has decided the charge and the minimum order, nothing can be ordered to a zone. */
export const isConfigured = (zone: DeliveryZone, tariff: Tariff | null): zone is OpenZone => zone.minOrderAmount !== null && (tariff !== null || isPriced(zone));

/** undefined: this product cannot travel that far. */
export const packagingFor = (product: PackagingType[], zone: PackagingType[]): PackagingType | undefined =>
  PREFERENCE.find((kind) => product.includes(kind) && zone.includes(kind));

export const toDecimalBand = (band: { minKm: number; maxKm: number | null; baseCharge: string | null; perKmCharge: string }): EarlierBand => ({
  minKm: new Decimal(band.minKm),
  maxKm: band.maxKm === null ? null : new Decimal(band.maxKm),
  baseCharge: band.baseCharge === null ? null : new Decimal(band.baseCharge),
  perKmCharge: new Decimal(band.perKmCharge),
});
