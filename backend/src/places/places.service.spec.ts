import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { SettingsService } from '../settings/settings.service.js';
import { LOOKUPS_PER_HOUR, PlacesService, readPlace } from './places.service.js';

const fetchMock = vi.fn<typeof fetch>();
const answer = (body: object, status = 200) => fetchMock.mockImplementation(() => Promise.resolve(Response.json(body, { status })));
const service = (provider = 'google', kitchen: object | null = { latitude: 17, longitude: 78 }) =>
  new PlacesService({ get: () => Promise.resolve(kitchen) } as unknown as SettingsService, { MAPS_PROVIDER: provider, GOOGLE_MAPS_API_KEY: 'secret-key' } as Env);

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const component = (longText: string, ...types: string[]) => ({ longText, types });
/** In the shape of Google's published schema; the address is made up. */
const place = {
  id: 'place-1',
  formattedAddress: '12, Test Road, Test Nagar, Hyderabad, Telangana 500050, India',
  addressComponents: [
    component('Test Nagar', 'sublocality_level_1', 'sublocality', 'political'),
    component('Hyderabad', 'locality', 'political'),
    component('Telangana', 'administrative_area_level_1', 'political'),
    component('India', 'country', 'political'),
    component('500 050', 'postal_code'),
  ],
};

describe('readPlace', () => {
  it('fills our fields without repeating the city, state or PIN code', () => {
    expect(readPlace(place)).toEqual({ placeId: 'place-1', formattedAddress: place.formattedAddress, addressLine: '12, Test Road, Test Nagar', locality: 'Test Nagar', city: 'Hyderabad', state: 'Telangana', pincode: '500050' });
  });

  it('leaves out what Google does not know', () => {
    expect(readPlace({ id: 'x', formattedAddress: 'Test Village, India', addressComponents: [] })).toMatchObject({ addressLine: 'Test Village', city: null, state: null, pincode: null });
  });
});

describe('PlacesService', () => {
  it('asks for addresses in India near the kitchen, with the key in a header', async () => {
    answer({ suggestions: [{ placePrediction: { placeId: 'place-1', types: ['premise'], structuredFormat: { mainText: { text: 'Test Towers' }, secondaryText: { text: 'Hyderabad, Telangana, India' } } } }, { queryPrediction: {} }] });
    expect(await service().suggest('u', 'test tow', 'session-1')).toEqual([{ placeId: 'place-1', title: 'Test Towers', detail: 'Hyderabad, Telangana, India', isNamed: true }]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete');
    expect(init!.headers).toMatchObject({ 'X-Goog-Api-Key': 'secret-key' });
    expect(JSON.parse(init!.body as string)).toMatchObject({ input: 'test tow', sessionToken: 'session-1', includedRegionCodes: ['in'], locationBias: { circle: { center: { latitude: 17, longitude: 78 } } } });
  });

  it('describes the choice within the same session, and remembers its PIN code', async () => {
    answer(place);
    const places = service();
    expect(await places.choose('u', 'place-1', 'session-1')).toMatchObject({ pincode: '500050' });
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/v1\/places\/place-1\?.*sessionToken=session-1/);
    expect(await places.isIn('place-1', '500050')).toBe(true);
    expect(await places.isIn('place-1', '530001')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says so when the provider fails, and confirms nothing', async () => {
    for (const [body, status] of [[{ error: 'quota' }, 429], [{ suggestions: 'none' }, 200]] as const) {
      answer(body, status);
      await expect(service().suggest('u', 'test', 's')).rejects.toMatchObject({ response: { code: 'PLACES_UNAVAILABLE' } });
    }
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(await service().isIn('place-1', '500050')).toBe(false);
  });

  it('asks nobody without a provider', async () => {
    const places = service('none');
    expect(places.isAvailable).toBe(false);
    await expect(places.suggest('u', 'test', 's')).rejects.toMatchObject({ status: 503 });
    expect(await places.isIn('place-1', '500050')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('limits each customer', async () => {
    answer({});
    const places = service();
    for (let i = 0; i < LOOKUPS_PER_HOUR; i++) await places.suggest('u', 'test', 's');
    await expect(places.suggest('u', 'test', 's')).rejects.toMatchObject({ status: 429 });
    await expect(places.suggest('someone else', 'test', 's')).resolves.toEqual([]);
  });
});
