import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { request } from "@/lib/browser-api";
import { settings, useChange } from "./api";

const KEY = ["admin", "settings"];

/** One setting that has a page of its own. `value` stays undefined with an API too old to know it. */
export function useSetting<T extends z.ZodType>(key: string, schema: T) {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(settings, "GET", "/admin/settings") });
  const change = useChange(settings, KEY);
  return {
    query,
    value: query.data && schema.safeParse(query.data.values[key]).data,
    values: query.data?.values,
    isSaving: change.isPending,
    error: change.error,
    /** `others`: further settings that are saved with it. */
    save: (value: z.input<T>, { others, onSuccess }: { others?: Record<string, unknown>; onSuccess?: () => void } = {}) => change.mutate({ method: "PATCH", path: "/admin/settings", body: { values: { [key]: value, ...others } } }, { onSuccess }),
  };
}
export const TOO_OLD = "This will work in a few minutes, once the new version is running everywhere. Please reload the page then.";
