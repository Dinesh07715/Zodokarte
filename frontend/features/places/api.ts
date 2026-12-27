import { useEffect, useState } from "react";
import { z } from "zod";

export const place = z.object({
  placeId: z.string().optional(),
  addressLine: z.string(),
  city: z.string().nullable(),
  district: z.string().nullish(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  /** How much of the map to show around it. */
  zoom: z.number().optional(),
});
export type Place = z.output<typeof place>;
export interface Near {
  latitude: number;
  longitude: number;
}
/** An address to choose from. Google tells its parts only once it is chosen. */
export interface AddressOption {
  id: string;
  title: string;
  detail: string;
  find: () => Promise<Place>;
}
/** The address nearest to a point and how many metres away it is, or null where none is known. The point itself stays as it is. */
export type AddressAt = (point: Near) => Promise<{ place: Place; distance: number } | null>;

/** Below this the map shows a whole area, whose middle is nobody's entrance. */
const STREET_ZOOM = 15;
export const isArea = ({ addressLine, zoom = 17 }: Pick<Place, "addressLine" | "zoom">) => !addressLine || zoom < STREET_ZOOM;

/** The shortest text worth a paid lookup. */
export const MIN_LETTERS = 3;
const PAUSE_MS = 300;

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
