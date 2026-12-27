import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "@/lib/browser-api";
import { place, usePausedInput, type AddressAt, type AddressOption, type Near, type Place } from "./api";

/**
 * Only draws the map. Next.js writes both into the page, so they are no secret: Google limits this key to our
 * website and to the Maps JavaScript API. Search, addresses and distances use another key, which stays on our server.
 */
const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
export const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID?.trim();
export const hasGoogleMap = !!KEY && !!MAP_ID;

const suggestions = z.array(z.object({ placeId: z.string(), title: z.string(), detail: z.string(), isNamed: z.boolean() }));
/** Six decimals are eleven centimetres, and what our API keeps. */
const round = (place: Place): Place => ({ ...place, latitude: place.latitude && Number(place.latitude.toFixed(6)), longitude: place.longitude && Number(place.longitude.toFixed(6)) });

/** Never asks twice for the same letters. `session`: one search, from the first letter to the choice, is billed together. */
export function useGoogle(text: string, session: string, enabled: boolean, near?: Near) {
  const { input, isReady } = usePausedInput(text);
  const query = useQuery({
    enabled: enabled && isReady,
    queryKey: ["google-places", input, near?.latitude.toFixed(2), near?.longitude.toFixed(2)],
    queryFn: () => request(suggestions, "POST", "/places/suggestions", { input, session, latitude: near?.latitude, longitude: near?.longitude }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = query.data?.map(
    ({ placeId, title, detail, isNamed }): AddressOption => ({
      id: placeId,
      title,
      detail,
      find: async () => {
        const chosen = round(await request(place, "POST", "/places/choice", { placeId, session }));
        // Google's address leaves out the name of the building, which is what a driver looks for.
        const isMissing = isNamed && title && !chosen.addressLine.toLowerCase().includes(title.toLowerCase());
        return isMissing ? { ...chosen, addressLine: [title, chosen.addressLine].filter(Boolean).join(", ") } : chosen;
      },
    }),
  );
  return { data: isReady ? data : undefined, isFetching: query.isFetching, isError: query.isError, error: query.error };
}

const at = z.object({ nearest: z.object({ place, distance: z.number() }).nullable() });
export const googleAddressAt: AddressAt = async ({ latitude, longitude }) => (await request(at, "POST", "/places/at", { latitude, longitude })).nearest;

type Libraries = { maps: google.maps.MapsLibrary; marker: google.maps.MarkerLibrary };
let loading: Promise<Libraries> | undefined;

/** Google's script, once and only where a map is shown. `onRefused`: Google does not accept the key, which it says only later. */
export function loadGoogleMaps(onRefused: () => void): Promise<Libraries> {
  const page = window as Window & { gm_authFailure?: () => void; onGoogleMaps?: () => void };
  page.gm_authFailure = onRefused;
  loading ??= new Promise<void>((resolve, reject) => {
    page.onGoogleMaps = resolve;
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: KEY ?? "", v: "quarterly", loading: "async", callback: "onGoogleMaps", language: "en", region: "IN" }).toString()}`;
    script.async = true;
    script.onerror = () => {
      script.remove();
      reject(new Error("Google Maps did not load"));
    };
    document.head.append(script);
  }).then(async () => {
    const [maps, marker] = await Promise.all([google.maps.importLibrary("maps"), google.maps.importLibrary("marker")]);
    return { maps: maps as google.maps.MapsLibrary, marker: marker as google.maps.MarkerLibrary };
  });
  // The next map tries again.
  loading.catch(() => (loading = undefined));
  return loading;
}
