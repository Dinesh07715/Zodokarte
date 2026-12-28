import { describe, expect, it } from 'vitest';
import { Prisma, type DeliveryZone, type PackagingType } from '../generated/prisma/client.js';
import { earlierCharge, isConfigured, packagingFor, tariffCharge, zoneFor } from './delivery-rules.js';

const d = (n: number | string) => new Prisma.Decimal(n);
const zone = (name: string, minKm: number, maxKm: number | null, allowedPackaging: PackagingType[], more: Partial<DeliveryZone> = {}) =>
  ({ name, minKm: d(minKm), maxKm: maxKm === null ? null : d(maxKm), allowedPackaging, isActive: true, baseCharge: d(40), perKmCharge: d(0), freeAboveAmount: null, minOrderAmount: d(0), ...more }) as DeliveryZone;

const ZONES = [
  zone('local', 0, 30, ['FRESH', 'TRAVEL_SAFE', 'VACUUM_SEALED']),
  zone('regional', 30, 200, ['TRAVEL_SAFE', 'VACUUM_SEALED']),
  zone('far', 200, null, ['VACUUM_SEALED']),
];

describe('zoneFor', () => {
  it.each([[0, 'local'], [0.01, 'local'], [30, 'local'], [30.01, 'regional'], [200, 'regional'], [200.01, 'far'], [2500, 'far']])('puts %s km in the %s zone', (km, name) => {
    expect(zoneFor(ZONES, d(km))?.name).toBe(name);
  });
  it('finds nothing where a zone is switched off or the last one ends', () => {
    expect(zoneFor([{ ...ZONES[0]!, isActive: false }], d(5))).toBeUndefined();
    expect(zoneFor(ZONES.slice(0, 2), d(201))).toBeUndefined();
  });
});

describe('packagingFor', () => {
  it.each<[PackagingType[], number, PackagingType | undefined]>([
    [['FRESH'], 0, 'FRESH'],
    [['FRESH'], 1, undefined],
    [['VACUUM_SEALED', 'FRESH'], 0, 'FRESH'],
    [['VACUUM_SEALED', 'TRAVEL_SAFE'], 1, 'TRAVEL_SAFE'],
    [['TRAVEL_SAFE'], 2, undefined],
    [['TRAVEL_SAFE', 'VACUUM_SEALED'], 2, 'VACUUM_SEALED'],
    [[], 0, undefined],
  ])('%s in zone %i travels as %s', (product, i, expected) => {
    expect(packagingFor(product, ZONES[i]!.allowedPackaging)).toBe(expected);
  });
});

describe('tariffCharge', () => {
  const tariff = { minCharge: '40', maxCharge: '180', perKmCharge: '6.50' };
  it.each([
    ['the minimum at the door', '0', '40.00'],
    ['the minimum while the kilometres cost less', '6.15', '40.00'],
    ['the kilometres just above it', '6.16', '40.04'],
    ['the kilometres in between, rounded to a paisa', '10.33', '67.15'],
    ['the kilometres just below the maximum', '27.69', '179.99'],
    ['the maximum from there on', '27.70', '180.00'],
    ['the maximum however far', '2500', '180.00'],
  ])('is %s: %s km', (_, km, expected) => expect(tariffCharge(tariff, d(km)).toFixed(2)).toBe(expected));
  it('is one charge for every distance where minimum and maximum are the same, or a kilometre costs nothing', () => {
    for (const km of [0, 10, 900]) {
      expect(tariffCharge({ ...tariff, maxCharge: '40' }, d(km)).toFixed(2)).toBe('40.00');
      expect(tariffCharge({ ...tariff, perKmCharge: '0' }, d(km)).toFixed(2)).toBe('40.00');
    }
  });
});

describe('charges by distance band, from before', () => {
  const priced = zone('local', 0, 30, ['FRESH'], { perKmCharge: d('2.35'), freeAboveAmount: d(1) });
  it('add the distance to the base, and are never free', () => {
    expect(earlierCharge(priced, d('10.33'))?.toFixed(2)).toBe('64.28');
    expect(earlierCharge({ ...priced, baseCharge: d(0), perKmCharge: d(0) }, d(10))).toBeNull();
    expect(earlierCharge({ ...priced, baseCharge: null }, d(10))).toBeNull();
  });
  it('open a zone with a minimum order, and so does a tariff', () => {
    const tariff = { minCharge: '1', maxCharge: '1', perKmCharge: '0' };
    expect(isConfigured(priced, null)).toBe(true);
    for (const undecided of [{ ...priced, baseCharge: null }, { ...priced, baseCharge: d(0), perKmCharge: d(0) }]) {
      expect(isConfigured(undecided, null)).toBe(false);
      expect(isConfigured(undecided, tariff)).toBe(true);
    }
    expect(isConfigured({ ...priced, minOrderAmount: null }, tariff)).toBe(false);
  });
});
