import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "@/lib/browser-api";
import { hasGeoapify } from "./geoapify";
import { hasGoogleMap } from "./google";

/**
 * Who finds addresses: Google wherever our API is connected to it, and until then Geoapify, never both.
 * Google's terms keep its addresses off other maps, so each has a map of its own.
 */
export function useMapsProvider(): { provider: "google" | "geoapify" | null; hasMap: boolean } {
  const { data, isPending } = useQuery({ queryKey: ["places-status"], queryFn: () => request(z.object({ isAvailable: z.boolean() }), "GET", "/places/status"), staleTime: Infinity, retry: false });
  if (data?.isAvailable) return { provider: "google", hasMap: hasGoogleMap };
  return !isPending && hasGeoapify ? { provider: "geoapify", hasMap: true } : { provider: null, hasMap: false };
}
