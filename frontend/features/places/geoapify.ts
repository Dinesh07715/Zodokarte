import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { usePausedInput, type Place } from "./api";
import { fitsState } from "./pincodes";

/** Next.js writes it into the page, so it is no secret: Geoapify limits it to our website instead. */
const KEY = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY?.trim();
export const hasGeoapify = !!KEY;
/** Leaflet fills in the braces. Its host must stay allowed in the Content-Security-Policy of next.config.ts. */
export const MAP_TILES = `https://maps.geoapify.com/v1/tile/osm-bright-smooth/{z}/{x}/{y}{r}.png?apiKey=${KEY}`;
/** Where an empty map starts. The search does not know it: customers look for places anywhere in India. */
export const HYDERABAD = { latitude: 17.385, longitude: 78.4867, zoom: 11 };

const text = z.string().nullish();
const answer = z.object({
  results: z.array(
    z.object({ place_id: text, lat: z.number(), lon: z.number(), result_type: text, name: text, housenumber: text, street: text, suburb: text, district: text, city: text, county: text, state_district: text, state: text, postcode: text, distance: z.number().nullish() }),
  ),
});
type Result = z.output<typeof answer>["results"][number];

/** They bring the map to the right place, but are no address yet. */
const AREAS = ["postcode", "city", "county", "state"];
/** Who runs the town is not part of an address: "Greater Hyderabad Municipal Corporation South Zone". */
const OFFICE = /\s*\b(?:municipal|city) corporation\b.*$/i;
/** How much of the map to show: an area as a whole, a building from close by. */
const ZOOM: Record<string, number> = { state: 7, county: 10, city: 12, postcode: 14, district: 14, suburb: 15, street: 16 };

export interface GeoapifySuggestion {
  id: string;
  title: string;
  detail: string;
  isState: boolean;
  place: Place;
}

/** Geoapify's address parts as our form fields. What it does not know stays null and is typed by the customer. */
function toSuggestion(r: Result): GeoapifySuggestion[] {
  const type = r.result_type ?? "";
  const state = r.state ?? null;
  const isState = type === "state";
  const city = (isState ? null : (r.city ?? r.county))?.replace(OFFICE, "") ?? null;
  const district = [r.state_district, r.county].find((name) => name && name !== city && name !== state) ?? null;
  const digits = r.postcode?.replace(/\s/g, "") ?? "";
  // A wrong PIN code would refuse a delivery or price it wrongly, so a doubtful one is typed instead.
  const pincode = /^[1-9]\d{5}$/.test(digits) && fitsState(digits, state) ? digits : null;
  const parts = [...new Set([r.name, r.housenumber, r.street, r.suburb, r.district].filter((part) => !!part && !OFFICE.test(part) && part !== city && part !== state && part !== digits))] as string[];
  const isArea = AREAS.includes(type);
  const [title, ...rest] = isArea ? [...new Set([type === "postcode" ? pincode : null, ...parts, city, isState ? state : null])].filter((part) => part !== null) : parts;
  if (!title || type === "country") return [];
  return [
    {
      id: r.place_id ?? `${r.lat},${r.lon}`,
      title,
      detail: [...new Set([...rest, city, district, isState ? "State" : state, pincode])].filter((part) => !!part && part !== title).join(", "),
      isState,
      place: { addressLine: isArea ? "" : parts.join(", "), city, district, state, pincode, latitude: r.lat, longitude: r.lon, zoom: ZOOM[type] ?? 17 },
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

async function ask(path: "autocomplete" | "search" | "reverse", params: Record<string, string>, signal?: AbortSignal): Promise<Result[]> {
  const query = new URLSearchParams({ ...params, format: "json", lang: "en", apiKey: KEY ?? "" });
  const timeout = AbortSignal.timeout(8000);
  const res = await fetch(`https://api.geoapify.com/v1/geocode/${path}?${query.toString()}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, referrerPolicy: "strict-origin-when-cross-origin" });
  if (!res.ok) throw new GeoapifyError(res.status);
  return answer.parse(await res.json()).results;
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
const SHOWN = 6;
/** Written differently on the map and by customers, on top of SHORT_FORMS. */
const SAME: [RegExp, string][] = [
  [/\bm\.?\s?g\b\.?/g, "mahatma gandhi"],
  [/\bbangalore\b/g, "bengaluru"],
];
const wordsOf = (text: string) => [...SAME, ...SHORT_FORMS].reduce((sofar, [from, to]) => sofar.replace(from, to), text.toLowerCase()).split(/[^\p{L}\p{M}\d]+/u).filter(Boolean);
/** How well a suggestion answers what was typed. Without every word in it, it is for Geoapify to say. */
function score(typed: string[], { title, detail }: GeoapifySuggestion) {
  const name = wordsOf(title);
  const all = [...name, ...wordsOf(detail)];
  if (!typed.every((word) => all.some((other) => other.startsWith(word)))) return { isMatch: false, name: 0, pairs: 0 };
  const text = ` ${all.join(" ")}`;
  return {
    isMatch: true,
    // "Connaught Place", but not "Tailor, Connaught Place": nothing in its name that was not typed.
    name: name.every((other) => typed.some((word) => other.startsWith(word))) ? name.length : 0,
    pairs: typed.filter((word, i) => i > 0 && text.includes(` ${typed[i - 1]} ${word}`)).length,
  };
}

function rank(input: string, found: GeoapifySuggestion[]): GeoapifySuggestion[] {
  const typed = wordsOf(input);
  return found
    .filter(({ isState, title }) => !isState || title.toLowerCase().includes(input)) // Worth showing only to those who type it.
    .map((suggestion) => ({ suggestion, ...score(typed, suggestion) }))
    .sort((a, b) => Number(b.isMatch) - Number(a.isMatch) || b.name - a.name || b.pairs - a.pairs)
    .map(({ suggestion }) => suggestion);
}
/** Something called what was typed first, with all the other words around it. */
const isAnswered = (input: string, found: GeoapifySuggestion[]) => {
  const typed = wordsOf(input);
  return found.some((suggestion) => score(typed, suggestion).isMatch && wordsOf(suggestion.title).some((word) => word.startsWith(typed[0] ?? "")));
};
const unique = (found: GeoapifySuggestion[]) => found.filter(({ title, detail }, i) => found.findIndex((f) => f.title === title && f.detail === detail) === i);

type Near = { latitude: number; longitude: number } | undefined;
/** All of India. Whether we deliver there is a separate question, which only our API answers. */
const lookFor = async (path: "autocomplete" | "search", text: string, near: Near, signal: AbortSignal, type?: "amenity") =>
  (await ask(path, { text, limit: String(SHOWN), filter: "countrycode:in", ...(type && { type }), ...(near && { bias: `proximity:${near.longitude.toFixed(2)},${near.latitude.toFixed(2)}` }) }, signal)).flatMap(toSuggestion);

/**
 * Autocompletion guesses at unfinished words. The full search reads whole addresses, in any order,
 * and "amenity" looks for hostels, shops and offices by name, which streets otherwise crowd out.
 */
async function searchFurther(input: string, near: Near, signal: AbortSignal): Promise<GeoapifySuggestion[]> {
  const simpler = simplify(input);
  const more = await Promise.allSettled([
    lookFor("search", input, near, signal),
    lookFor("autocomplete", input, near, signal, "amenity"),
    ...(simpler ? [lookFor("autocomplete", simpler, near, signal)] : []),
  ]);
  return more.flatMap((answered) => (answered.status === "fulfilled" ? answered.value : []));
}

/** Never asks twice for the same letters. What is found first is shown at once, and more follows only where that is little. */
export function useGeoapify(text: string, enabled: boolean, near?: Near) {
  const { input, isReady } = usePausedInput(text);
  const isOn = hasGeoapify && enabled && isReady;
  const key = [input, near?.latitude.toFixed(2), near?.longitude.toFixed(2)];
  const settings = { staleTime: 5 * 60_000, retry: false };
  const first = useQuery({ ...settings, enabled: isOn, queryKey: ["geoapify", ...key], queryFn: async ({ signal }) => unique(rank(input, await lookFor("autocomplete", input, near, signal))) });
  const isLittle = !!first.data && input.length > 5 && (first.data.length < ENOUGH || !isAnswered(input, first.data));
  const more = useQuery({ ...settings, enabled: isOn && isLittle, queryKey: ["geoapify-further", ...key], queryFn: ({ signal }) => searchFurther(input, near, signal) });
  const found = isLittle && more.data ? unique(rank(input, [...first.data, ...more.data])).slice(0, SHOWN) : first.data;
  return { data: isReady ? found : undefined, isFetching: first.isFetching || more.isFetching, isError: first.isError, error: first.error };
}

/** Metres. */
const SAME_BUILDING = 20;
/** The address nearest to a point and how many metres away it is, or null where nobody has written one down. The point itself stays as it is. */
export async function addressAt({ latitude, longitude }: { latitude: number; longitude: number }): Promise<{ place: Place; distance: number } | null> {
  const [nearest] = await ask("reverse", { lat: String(latitude), lon: String(longitude), limit: "1" });
  if (!nearest) return null;
  const distance = nearest.distance ?? 0;
  // Further away, the name and number are a neighbour's. The street, area and PIN code still help.
  const known = distance > SAME_BUILDING ? { ...nearest, name: null, housenumber: null } : nearest;
  const [found] = [known, { ...known, result_type: "postcode" }].flatMap(toSuggestion);
  return found ? { place: { ...found.place, latitude, longitude }, distance } : null;
}
