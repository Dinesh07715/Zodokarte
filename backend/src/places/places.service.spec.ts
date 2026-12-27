import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { GoogleMapsService } from '../maps/google-maps.service.js';
import type { SettingsService } from '../settings/settings.service.js';
import { LOOKUPS_PER_HOUR, PlacesService, readPlace } from './places.service.js';

const fetchMock = vi.fn<typeof fetch>();
const answer = (body: object, status = 200) => fetchMock.mockImplementation(() => Promise.resolve(Response.json(body, { status })));
const service = (provider = 'google', kitchen: object | null = { latitude: 17, longitude: 78 }) =>
  new PlacesService({ get: () => Promise.resolve(kitchen) } as unknown as SettingsService, new GoogleMapsService({ MAPS_PROVIDER: provider, GOOGLE_MAPS_API_KEY: 'secret-key', GOOGLE_MAPS_DAILY_LIMIT: 1000 } as Env));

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
  location: { latitude: 17.49, longitude: 78.33 },
  types: ['premise'],
};

describe('readPlace', () => {
  it('fills our fields without repeating the city, state or PIN code', () => {
    expect(readPlace(place)).toEqual({ placeId: 'place-1', formattedAddress: place.formattedAddress, addressLine: '12, Test Road, Test Nagar', locality: 'Test Nagar', city: 'Hyderabad', state: 'Telangana', pincode: '500050', latitude: 17.49, longitude: 78.33, zoom: 17 });
  });

  it('tells an area from an address, and drops a made-up code', () => {
    expect(readPlace({ ...place, types: ['locality', 'political'] }).zoom).toBeLessThan(15);
    expect(readPlace({ ...place, formattedAddress: 'F9RX+2P, Test Nagar, Hyderabad, Telangana 500050, India' }).addressLine).toBe('Test Nagar');
  });

  it('leaves out what Google does not know', () => {
    expect(readPlace({ id: 'x', formattedAddress: 'Test Village, India', addressComponents: [], types: [] })).toMatchObject({ addressLine: 'Test Village', city: null, state: null, pincode: null });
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

  it('prefers what is near the customer over what is near the kitchen', async () => {
    answer({});
    await service().suggest('u', 'test', 's', { latitude: 12.97, longitude: 77.59 });
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toMatchObject({ locationBias: { circle: { center: { latitude: 12.97, longitude: 77.59 } } } });
  });

  describe('at a point', () => {
    const at = { latitude: 17.4948, longitude: 78.3996 };
    const result = (lat: number, extra: object = {}) => ({
      place_id: 'near',
      formatted_address: 'H No 5, Test Street, Test Colony, Hyderabad, Telangana 500072, India',
      address_components: [
        { long_name: 'Test Street', types: ['route'] },
        { long_name: 'Test Colony', types: ['sublocality', 'sublocality_level_1'] },
        { long_name: 'Hyderabad', types: ['locality'] },
        { long_name: 'Telangana', types: ['administrative_area_level_1'] },
        { long_name: '500072', types: ['postal_code'] },
      ],
      geometry: { location: { lat, lng: 78.3996 } },
      types: ['street_address'],
      ...extra,
    });

    it('reads the address there, keeps the point itself and asks once', async () => {
      answer({ status: 'OK', results: [result(17.4949)] });
      const places = service();
      expect(await places.at('u', at)).toMatchObject({ place: { addressLine: 'H No 5, Test Street, Test Colony', pincode: '500072', city: 'Hyderabad', ...at }, distance: 11 });
      expect(await places.pincodeAt(at)).toBe('500072');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0]![0]).toContain('latlng=17.494800%2C78.399600');
    });

    it("leaves out a neighbour's house number", async () => {
      answer({ status: 'OK', results: [result(17.4958)] });
      expect((await service().at('u', at))?.place.addressLine).toBe('Test Street, Test Colony');
    });

    it('skips made-up codes and says when nothing is known', async () => {
      answer({ status: 'OK', results: [result(17.4948, { place_id: 'code', types: ['plus_code'] }), result(17.4948)] });
      expect((await service().at('u', at))?.place.placeId).toBe('near');
      answer({ status: 'ZERO_RESULTS', results: [] });
      expect(await service().at('u', at)).toBeNull();
    });

    it('takes a refusal inside a successful answer for a failure', async () => {
      answer({ status: 'REQUEST_DENIED', results: [], error_message: 'no' });
      await expect(service().at('u', at)).rejects.toMatchObject({ status: 503 });
      expect(await service().pincodeAt(at)).toBeNull();
    });
  });
});
