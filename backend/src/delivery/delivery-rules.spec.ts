import { describe, expect, it } from 'vitest';
import { Prisma, type DeliveryZone, type PackagingType } from '../generated/prisma/client.js';
import { deliveryCharge, isConfigured, packagingFor, zoneFor, type ConfiguredZone } from './delivery-rules.js';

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

describe('deliveryCharge', () => {
  const priced = zone('local', 0, 30, ['FRESH'], { perKmCharge: d('2.35'), freeAboveAmount: d(500) }) as ConfiguredZone;
  it('adds the distance to the base, rounded to a paisa', () => expect(deliveryCharge(priced, d('10.33'), d(100)).toFixed(2)).toBe('64.28'));
  it('is free from the free amount on', () => {
    expect(deliveryCharge(priced, d(10), d('499.99')).toFixed(2)).toBe('63.50');
    expect(deliveryCharge(priced, d(10), d(500)).toFixed(2)).toBe('0.00');
  });
  it('needs both a charge and a minimum order, and 0 is a decision', () => {
    expect(isConfigured(priced)).toBe(true);
    expect(isConfigured({ ...priced, baseCharge: d(0) })).toBe(true);
    expect(isConfigured({ ...priced, baseCharge: null })).toBe(false);
    expect(isConfigured({ ...priced, minOrderAmount: null })).toBe(false);
  });
});
