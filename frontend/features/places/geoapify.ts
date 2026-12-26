import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { usePausedInput, type Place } from "./api";

/** Next.js writes it into the page, so it is no secret: Geoapify limits it to our website instead. */
const KEY = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY?.trim();
export const hasGeoapify = !!KEY;

const text = z.string().nullish();
const answer = z.object({
  results: z.array(
    z.object({ place_id: z.string(), lat: z.number(), lon: z.number(), result_type: text, name: text, housenumber: text, street: text, suburb: text, district: text, city: text, county: text, state: text, postcode: text }),
  ),
});
type Result = z.output<typeof answer>["results"][number];

/** Too large to deliver to. */
const AREAS = ["postcode", "city", "county", "state", "country"];

export interface GeoapifySuggestion {
  id: string;
  title: string;
  detail: string;
  place: Place;
}

/** Geoapify's address parts as our form fields. What it does not know stays null and is typed by the customer. */
function toSuggestion(r: Result): GeoapifySuggestion[] {
  const city = r.city ?? r.county ?? null;
  const state = r.state ?? null;
  const digits = r.postcode?.replace(/\s/g, "") ?? "";
  const pincode = /^[1-9]\d{5}$/.test(digits) ? digits : null;
  const parts = [r.name, r.housenumber, r.street, r.suburb, r.district].filter((part) => !!part && part !== city && part !== state);
  const [title, ...rest] = new Set(parts as string[]);
  if (!title || AREAS.includes(r.result_type ?? "")) return [];
  return [
    {
      id: r.place_id,
      title,
      detail: [...rest, city, state, pincode].filter(Boolean).join(", "),
      place: { addressLine: [title, ...rest].join(", "), city, state, pincode, latitude: r.lat, longitude: r.lon },
    },
  ];
}

async function search(input: string, signal: AbortSignal): Promise<GeoapifySuggestion[]> {
  // Near Hyderabad first, where the kitchen is. The order is longitude, latitude.
  const query = new URLSearchParams({ text: input, format: "json", lang: "en", limit: "5", filter: "countrycode:in", bias: "proximity:78.4867,17.385", apiKey: KEY ?? "" });
  const res = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${query.toString()}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), referrerPolicy: "strict-origin-when-cross-origin" });
  // 401: the key is wrong or not allowed on this website. 429: the day's free lookups are used up.
  // Only the status: the address of the request holds the key and somebody's address.
  if (!res.ok) throw new Error(`Geoapify answered ${res.status}`);
  const found = answer.parse(await res.json()).results.flatMap(toSuggestion);
  return found.filter(({ title, detail }, i) => found.findIndex((f) => f.title === title && f.detail === detail) === i);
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
