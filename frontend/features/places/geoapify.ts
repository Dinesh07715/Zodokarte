import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { usePausedInput, type Place } from "./api";

/** Next.js writes it into the page, so it is no secret: Geoapify limits it to our website instead. */
const KEY = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY?.trim();
export const hasGeoapify = !!KEY;
/** Leaflet fills in the braces. Its host must stay allowed in the Content-Security-Policy of next.config.ts. */
export const MAP_TILES = `https://maps.geoapify.com/v1/tile/osm-bright-smooth/{z}/{x}/{y}{r}.png?apiKey=${KEY}`;
/** Where the kitchen is. Results near it come first, and an empty map starts here; nothing is left out because of it. */
export const HYDERABAD = { latitude: 17.385, longitude: 78.4867, zoom: 11 };

const text = z.string().nullish();
const answer = z.object({
  results: z.array(
    z.object({ place_id: text, lat: z.number(), lon: z.number(), result_type: text, name: text, housenumber: text, street: text, suburb: text, district: text, city: text, county: text, state: text, postcode: text }),
  ),
});
type Result = z.output<typeof answer>["results"][number];

/** They bring the map to the right place, but are no address yet. */
const AREAS = ["postcode", "city", "county"];
const TOO_LARGE = ["state", "country"];
/** How much of the map to show: an area as a whole, a building from close by. */
const ZOOM: Record<string, number> = { county: 10, city: 12, postcode: 14, district: 14, suburb: 15, street: 16 };

export interface GeoapifySuggestion {
  id: string;
  title: string;
  detail: string;
  place: Place;
}

/** Geoapify's address parts as our form fields. What it does not know stays null and is typed by the customer. */
function toSuggestion(r: Result): GeoapifySuggestion[] {
  const type = r.result_type ?? "";
  const city = r.city ?? r.county ?? null;
  const state = r.state ?? null;
  const digits = r.postcode?.replace(/\s/g, "") ?? "";
  const pincode = /^[1-9]\d{5}$/.test(digits) ? digits : null;
  const parts = [...new Set([r.name, r.housenumber, r.street, r.suburb, r.district].filter((part) => !!part && part !== city && part !== state && part !== pincode))] as string[];
  const isArea = AREAS.includes(type);
  const [title, ...rest] = isArea ? [...new Set([type === "postcode" ? pincode : null, ...parts, city])].filter((part) => part !== null) : parts;
  if (!title || TOO_LARGE.includes(type)) return [];
  return [
    {
      id: r.place_id ?? `${r.lat},${r.lon}`,
      title,
      detail: [...new Set([...rest, city, state, pincode])].filter((part) => !!part && part !== title).join(", "),
      place: { addressLine: isArea ? "" : parts.join(", "), city, state, pincode, latitude: r.lat, longitude: r.lon, zoom: ZOOM[type] ?? 17 },
    },
  ];
}

/** 429: too many lookups a second, or the day's allowance is used up. */
export class GeoapifyError extends Error {
  constructor(readonly status: number) {
    // Only the status: the address of the request holds the key and somebody's address.
    super(`Geoapify answered ${status}`);
  }
}

async function ask(path: "autocomplete" | "search" | "reverse", params: Record<string, string>, signal?: AbortSignal): Promise<GeoapifySuggestion[]> {
  const query = new URLSearchParams({ ...params, format: "json", lang: "en", apiKey: KEY ?? "" });
  const timeout = AbortSignal.timeout(8000);
  const res = await fetch(`https://api.geoapify.com/v1/geocode/${path}?${query.toString()}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, referrerPolicy: "strict-origin-when-cross-origin" });
  if (!res.ok) throw new GeoapifyError(res.status);
  return answer.parse(await res.json()).results.flatMap(toSuggestion);
}

const SHORT_FORMS: [RegExp, string][] = [
  [/\brd\b/g, "road"],
  [/\bst\b/g, "street"],
  [/\bngr\b/g, "nagar"],
  [/\b(clny|col)\b/g, "colony"],
  [/\bapts?\b/g, "apartments"],
  [/\bhyd\b/g, "hyderabad"],
  // "Chandanagar" and "Chanda Nagar" are both written.
  [/\b(\w{3,})(nagar|guda|pally|palli|puram)\b/g, "$1 $2"],
];

/** The same address with less in it: maps often know the street or locality, but not the building or the landmark. */
export function simplify(input: string): string | null {
  const parts = input.split(",").map((part) => part.trim()).filter((part) => part && !/^(near|opp|opposite|behind|beside|next to)\b/.test(part));
  const words = parts[0]?.split(" ") ?? [];
  const rest = parts.length > 1 ? parts.slice(1).join(", ") : words.length > 3 ? words.slice(Math.ceil(words.length / 2)).join(" ") : input;
  const simpler = SHORT_FORMS.reduce((sofar, [from, to]) => sofar.replace(from, to), rest);
  return simpler === input || simpler.length < 3 ? null : simpler;
}

const ENOUGH = 3;
/** How many of the typed words a suggestion contains. */
const matching = (words: string[], { title, detail }: GeoapifySuggestion) => words.filter((word) => `${title} ${detail}`.toLowerCase().includes(word)).length;
const SHOWN = 6;

/** All of India. Whether we deliver there is a separate question, which only our API answers. */
async function search(input: string, signal: AbortSignal): Promise<GeoapifySuggestion[]> {
  const everywhere = { limit: String(SHOWN), filter: "countrycode:in", bias: `proximity:${HYDERABAD.longitude},${HYDERABAD.latitude}` };
  const found = await ask("autocomplete", { text: input, ...everywhere }, signal);
  const words = input.toLowerCase().split(/[\s,]+/).filter((word) => word.length > 2);
  const hasMatch = found.some((suggestion) => matching(words, suggestion) === words.length);
  if (input.length > 5 && (found.length < ENOUGH || !hasMatch)) {
    // Autocompletion guesses at unfinished words. The full search reads whole addresses, in any order,
    // and "amenity" looks for hostels, shops and offices by name, which streets otherwise crowd out.
    const simpler = simplify(input);
    const more = await Promise.allSettled([
      ask("search", { text: input, ...everywhere }, signal),
      ask("autocomplete", { text: input, type: "amenity", ...everywhere }, signal),
      ...(simpler ? [ask("autocomplete", { text: simpler, ...everywhere }, signal)] : []),
    ]);
    found.push(...more.flatMap((answered) => (answered.status === "fulfilled" ? answered.value : [])));
    found.sort((a, b) => matching(words, b) - matching(words, a));
  }
  return found.filter(({ title, detail }, i) => found.findIndex((f) => f.title === title && f.detail === detail) === i).slice(0, SHOWN);
}

/** Never asks twice for the same letters. */
export function useGeoapify(text: string, enabled: boolean) {
  const { input, isReady } = usePausedInput(text);
  const query = useQuery({
    enabled: hasGeoapify && enabled && isReady,
    queryKey: ["geoapify", input],
    queryFn: ({ signal }) => search(input, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return { ...query, data: isReady ? query.data : undefined };
}

/** The address at a point on the map, or null where nobody has written one down. */
export async function addressAt({ latitude, longitude }: { latitude: number; longitude: number }): Promise<Place | null> {
  const [found] = await ask("reverse", { lat: String(latitude), lon: String(longitude), limit: "1" });
  return found ? { ...found.place, latitude, longitude } : null;
}
