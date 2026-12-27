import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SettingsService } from '../settings/settings.service.js';
import { toGeo } from '../common/point.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import type { PlacesService } from '../places/places.service.js';
import { RoadDistanceService, type RoadDistance } from './road-distance.service.js';

const kitchen = { latitude: 17, longitude: 78 };
const fetchMock = vi.fn<typeof fetch>();
const answer = (body: object, status = 200) => fetchMock.mockImplementation(() => Promise.resolve(Response.json(body, { status })));
const route = (distanceMeters: number, type = ['postal_code']) => ({ routes: [{ distanceMeters }], geocodingResults: { destination: { type } } });

interface Setup {
  entered?: string;
  location?: typeof kitchen | null;
  provider?: string;
  /** The PIN code Google knows at a point. */
  pincodeAt?: string | null;
}
const km = (found: RoadDistance) => found.km?.toString() ?? null;
function service({ entered, location = kitchen, provider = 'google', pincodeAt = '500072' }: Setup = {}) {
  const prisma = { deliveryPincode: { findUnique: () => Promise.resolve(entered ? { distanceKm: new Prisma.Decimal(entered) } : null), count: () => Promise.resolve(entered ? 1 : 0) } };
  const maps = new GoogleMapsService({ MAPS_PROVIDER: provider, GOOGLE_MAPS_API_KEY: 'secret-key', GOOGLE_MAPS_DAILY_LIMIT: 1000 } as Env);
  return new RoadDistanceService(prisma as unknown as PrismaService, { get: () => Promise.resolve(location) } as unknown as SettingsService, maps, { pincodeAt: () => Promise.resolve(pincodeAt) } as unknown as PlacesService);
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('RoadDistanceService', () => {
  it("prefers the owner's own distance and then asks nobody", async () => {
    expect(km(await service({ entered: '12.5' }).find('500001'))).toBe('12.5');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('measures to the exact place the customer chose, whatever the PIN code says', async () => {
    answer(route(4200, []));
    expect(km(await service({ entered: '12.5' }).find('500001', 'place-1'))).toBe('4.2');
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toMatchObject({ destination: { placeId: 'place-1' } });
  });

  it('goes by the PIN code when the place cannot be reached', async () => {
    answer({ error: 'no' }, 500);
    expect(km(await service({ entered: '12.5' }).find('500001', 'place-1'))).toBe('12.5');
    expect(km(await service({ entered: '12.5', provider: 'none' }).find('500001', 'place-1'))).toBe('12.5');
  });

  it('asks for a driving route from the kitchen, once per PIN code', async () => {
    answer(route(148_256));
    const distances = service();
    expect(km(await distances.find('506002'))).toBe('148.256');
    await distances.find('506002');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init!.body as string)).toMatchObject({ origin: { location: { latLng: kitchen } }, destination: { address: '506002, India' }, travelMode: 'DRIVE' });
  });

  it.each([
    ['there is no route', {}, 200, false],
    ['the PIN code was taken for another place', route(5000, ['locality']), 200, false],
    ['the provider refuses', { error: 'quota' }, 429, true],
    ['the answer makes no sense', { routes: [{ distanceMeters: 'far' }] }, 200, true],
  ])('knows nothing, and never guesses, when %s', async (_, body, status, isTemporary) => {
    answer(body, status);
    expect(await service().find('999999')).toEqual({ km: null, isTemporary });
  });

  it('knows nothing when the network fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(await service().find('506002')).toEqual({ km: null, isTemporary: true });
  });

  it('needs a kitchen location or an entered distance', async () => {
    expect(await service({ location: null }).find('506002')).toEqual({ km: null, isTemporary: false });
    expect(await service({ location: null }).isAvailable()).toBe(false);
    expect(await service({ provider: 'none' }).isAvailable()).toBe(false);
    expect(await service({ provider: 'none', entered: '3' }).isAvailable()).toBe(true);
    expect(await service().isAvailable()).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('to an exact point', () => {
    const point = toGeo({ latitude: 17.4948, longitude: 78.3996 });
    /** Metres to the point, and to the PIN code. */
    const routes = (toPoint: number | null, toPincode: number | null = null) =>
      fetchMock.mockImplementation((_, init) => {
        const { destination } = JSON.parse(init!.body as string) as { destination: { location?: object } };
        const metres = destination.location ? toPoint : toPincode;
        return Promise.resolve(Response.json(metres === null ? {} : route(metres)));
      });

    it('asks for the road to that very point and keeps the metres', async () => {
      routes(6842);
      expect(km(await service({ entered: '12.5' }).find('500072', point))).toBe('6.842');
      expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toMatchObject({ destination: { location: { latLng: { latitude: 17.4948, longitude: 78.3996 } } }, travelMode: 'DRIVE' });
    });

    it.each([
      ['the PIN code is further', '30', 6000, '30'],
      ['the point is further', '5', 80_000, '80'],
    ])('goes by the longer way when the point lies in another PIN code: %s', async (_, entered, metres, expected) => {
      routes(metres);
      for (const pincodeAt of ['500050', null]) expect(km(await service({ entered, pincodeAt }).find('500072', point))).toBe(expected);
    });

    it('knows nothing when the point lies elsewhere and the PIN code is unknown', async () => {
      routes(6000, null);
      expect(km(await service({ pincodeAt: '500050' }).find('500072', point))).toBeNull();
    });

    it('does not fall back to the PIN code where no road leads to the point', async () => {
      routes(null);
      expect(await service({ entered: '5' }).find('500072', point)).toEqual({ km: null, isTemporary: false });
    });

    it('goes by the PIN code the owner entered while Google fails, and otherwise says it is temporary', async () => {
      answer({ error: 'down' }, 503);
      expect(km(await service({ entered: '12.5' }).find('500072', point))).toBe('12.5');
      expect(await service().find('500072', point)).toEqual({ km: null, isTemporary: true });
      expect(km(await service({ entered: '12.5', provider: 'none' }).find('500072', point))).toBe('12.5');
      expect(km(await service({ entered: '12.5', location: null }).find('500072', point))).toBe('12.5');
      expect(await service({ location: null }).find('500072', point)).toEqual({ km: null, isTemporary: false });
    });
  });
});
