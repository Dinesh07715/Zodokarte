import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { request } from "@/lib/browser-api";

const suggestion = z.object({ placeId: z.string(), title: z.string(), detail: z.string(), isNamed: z.boolean() });
export type Suggestion = z.output<typeof suggestion>;

const place = z.object({
  placeId: z.string().optional(),
  addressLine: z.string(),
  city: z.string().nullable(),
  district: z.string().nullish(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});
/** `zoom`: how much of the map to show around it. */
export type Place = z.output<typeof place> & { zoom?: number };

/** The shortest text worth a paid lookup. */
export const MIN_LETTERS = 3;
const PAUSE_MS = 300;

/** Whether the API has a maps provider. Not `enabled`: tells only what is already known. */
export const usePlacesStatus = (enabled = true) =>
  useQuery({ enabled, queryKey: ["places-status"], queryFn: () => request(z.object({ isAvailable: z.boolean() }), "GET", "/places/status"), staleTime: Infinity, retry: false });

/** What has been typed, once the customer pauses, and whether it is worth a lookup. */
export function usePausedInput(text: string) {
  const typed = text.trim().replace(/\s+/g, " ").toLowerCase();
  const [input, setInput] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setInput(typed), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  return { input, isReady: input.length >= MIN_LETTERS && input === typed };
}

/** Never asks twice for the same letters. */
export function useSuggestions(text: string, session: string, enabled: boolean) {
  const { input, isReady } = usePausedInput(text);
  return useQuery({
    enabled: enabled && isReady,
    queryKey: ["place-suggestions", input],
    queryFn: () => request(z.array(suggestion), "POST", "/places/suggestions", { input, session }),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export async function choosePlace({ placeId, title, isNamed }: Suggestion, session: string): Promise<Place> {
  const chosen = await request(place, "POST", "/places/choice", { placeId, session });
  // Google's address leaves out the name of the building, which is what a driver looks for.
  const isMissing = isNamed && title && !chosen.addressLine.toLowerCase().includes(title.toLowerCase());
  return isMissing ? { ...chosen, addressLine: [title, chosen.addressLine].filter(Boolean).join(", ") } : chosen;
}
