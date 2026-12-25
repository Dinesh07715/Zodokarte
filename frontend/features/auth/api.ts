import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "@/lib/browser-api";
import { useSharedQuery } from "@/lib/use-shared-query";

const session = z.object({
  user: z
    .object({
      role: z.enum(["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"]),
      name: z.string().nullable(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
    })
    .nullable(),
});

const sessionQuery = queryOptions({ queryKey: ["session"], queryFn: () => request(session, "GET", "/auth/session"), staleTime: 60_000 });
export const useSession = () => useSharedQuery(sessionQuery);

/**
 * Call after signing in. Next.js keeps earlier pages alive in the background, so the
 * session must be up to date before returning to one that sends visitors to sign in.
 */
export function useRefreshSession() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    // The API moves what this browser had collected into the customer's own cart.
    await queryClient.invalidateQueries({ queryKey: ["cart"] });
  };
}

export const otpSent = z.object({ channel: z.enum(["SMS", "DEVELOPMENT_LOG"]), expiresInSeconds: z.number(), resendAfterSeconds: z.number() });

/** Where to go after signing in. Only ever a page of this site. */
export function safeNext(next: string | null, fallback: string): string {
  if (!next?.startsWith("/")) return fallback;
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin ? url.pathname + url.search : fallback;
}
