export interface Point {
  latitude: number;
  longitude: number;
}

/**
 * An exact point where a place is kept, as a geo URI (RFC 5870): "geo:17.495123,78.325456".
 * Never a place identifier of Google's, which has no colon.
 */
export const toGeo = ({ latitude, longitude }: Point): string => `geo:${latitude.toFixed(6)},${longitude.toFixed(6)}`;

export function readGeo(place: string | null | undefined): Point | null {
  const [, latitude, longitude] = /^geo:(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(place ?? '') ?? [];
  return latitude && longitude ? { latitude: Number(latitude), longitude: Number(longitude) } : null;
}

/** The point of an address, if it has one. */
export const geoOf = ({ latitude, longitude }: Partial<Point>): string | null => (latitude !== undefined && longitude !== undefined ? toGeo({ latitude, longitude }) : null);
