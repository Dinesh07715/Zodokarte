import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SettingsService } from '../settings/settings.service.js';
import { RoadDistanceService } from './road-distance.service.js';

const kitchen = { latitude: 17, longitude: 78 };
const fetchMock = vi.fn<typeof fetch>();
const answer = (body: object, status = 200) => fetchMock.mockImplementation(() => Promise.resolve(Response.json(body, { status })));
const route = (distanceMeters: number, type = ['postal_code']) => ({ routes: [{ distanceMeters }], geocodingResults: { destination: { type } } });

interface Setup {
  entered?: string;
  location?: typeof kitchen | null;
  provider?: string;
}
function service({ entered, location = kitchen, provider = 'google' }: Setup = {}) {
  const prisma = { deliveryPincode: { findUnique: () => Promise.resolve(entered ? { distanceKm: new Prisma.Decimal(entered) } : null), count: () => Promise.resolve(entered ? 1 : 0) } };
  return new RoadDistanceService(prisma as unknown as PrismaService, { get: () => Promise.resolve(location) } as unknown as SettingsService, { MAPS_PROVIDER: provider, GOOGLE_MAPS_API_KEY: 'secret-key', GEOAPIFY_API_KEY: 'other-key' } as Env);
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('RoadDistanceService', () => {
  it("prefers the owner's own distance and then asks nobody", async () => {
    expect((await service({ entered: '12.5' }).find('500001'))?.toString()).toBe('12.5');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('measures to the exact place the customer chose, whatever the PIN code says', async () => {
    answer(route(4200, []));
    expect((await service({ entered: '12.5' }).find('500001', 'place-1'))?.toString()).toBe('4.2');
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toMatchObject({ destination: { placeId: 'place-1' } });
  });

  it('goes by the PIN code when the place cannot be reached', async () => {
    answer({ error: 'no' }, 500);
    expect((await service({ entered: '12.5' }).find('500001', 'place-1'))?.toString()).toBe('12.5');
    expect((await service({ entered: '12.5', provider: 'none' }).find('500001', 'place-1'))?.toString()).toBe('12.5');
  });

  it('asks for a driving route from the kitchen, once per PIN code', async () => {
    answer(route(148_256));
    const distances = service();
    expect((await distances.find('506002'))?.toString()).toBe('148.26');
    await distances.find('506002');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init!.body as string)).toMatchObject({ origin: { location: { latLng: kitchen } }, destination: { address: '506002, India' }, travelMode: 'DRIVE' });
  });

  it.each([
    ['there is no route', {}, 200],
    ['the PIN code was taken for another place', route(5000, ['locality']), 200],
    ['the provider refuses', { error: 'quota' }, 429],
    ['the answer makes no sense', { routes: [{ distanceMeters: 'far' }] }, 200],
  ])('knows nothing, and never guesses, when %s', async (_, body, status) => {
    answer(body, status);
    expect(await service().find('999999')).toBeNull();
  });

  it('knows nothing when the network fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(await service().find('506002')).toBeNull();
  });

  it('needs a kitchen location or an entered distance', async () => {
    expect(await service({ location: null }).find('506002')).toBeNull();
    expect(await service({ location: null }).isAvailable()).toBe(false);
    expect(await service({ provider: 'none' }).isAvailable()).toBe(false);
    expect(await service({ provider: 'none', entered: '3' }).isAvailable()).toBe(true);
    expect(await service().isAvailable()).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('with Geoapify', () => {
  const place = (postcode: string, result_type = 'postcode') => ({ results: [{ lat: 17.49, lon: 78.41, postcode, result_type }] });
  const answers = (...bodies: object[]) => bodies.forEach((body) => fetchMock.mockResolvedValueOnce(Response.json(body)));
  const urls = () => fetchMock.mock.calls.map(([url]) => new URL(url));

  it('finds the PIN code, then the way there by road, once', async () => {
    answers(place('500 072'), { features: [{ properties: { distance: 12_345 } }] });
    const distances = service({ provider: 'geoapify' });
    expect((await distances.find('500072'))?.toString()).toBe('12.35');
    expect((await distances.find('500072'))?.toString()).toBe('12.35');
    expect(urls().map((u) => u.pathname)).toEqual(['/v1/geocode/search', '/v1/routing']);
    expect(urls()[0]!.searchParams.get('text')).toBe('500072, India');
    expect(urls()[1]!.searchParams.get('waypoints')).toBe('17,78|17.49,78.41');
  });

  it('never guesses, and asks nobody when the owner knows', async () => {
    answers(place('500001'));
    expect(await service({ provider: 'geoapify' }).find('500072')).toBeNull();
    answers(place('500072', 'suburb'));
    expect(await service({ provider: 'geoapify' }).find('500072')).toBeNull();
    answers(place('500072'), { features: [] });
    expect(await service({ provider: 'geoapify' }).find('500072')).toBeNull();
    fetchMock.mockClear();
    expect((await service({ provider: 'geoapify', entered: '9' }).find('500072', 'place-1'))?.toString()).toBe('9');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
