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

const signInMethods = z.object({ sms: z.boolean(), whatsapp: z.boolean().default(false), google: z.boolean() });
/** How customers can sign in. When the API cannot say, the mobile number is offered as always, and it explains itself. */
export const useSignInMethods = () =>
  useSharedQuery(
    queryOptions({
      queryKey: ["sign-in-methods"],
      queryFn: () => request(signInMethods, "GET", "/auth/methods").catch(() => ({ sms: true, whatsapp: false, google: false })),
      staleTime: 60_000,
    }),
  );

/**
 * Whether to ask for a mobile number before a booking or order: only of customers who came with Google and
 * have none yet, and only while a code can prove it. The API decides the same.
 */
export function useNeedsPhone(user: { phone: string | null } | null | undefined): boolean {
  const { data } = useSignInMethods();
  return !!user && !user.phone && !!(data?.sms || data?.whatsapp);
}

/** What the API adds to the address when it sends somebody back without signing them in. */
const GOOGLE_PROBLEMS: Record<string, string> = {
  cancelled: "You did not finish signing in with Google. You can try again.",
  failed: "Signing in with Google did not work. Please try again.",
  unverified: "Google has not verified the email address of this account. Please verify it with Google, or use another account.",
  blocked: "This account cannot sign in here. Please contact us.",
  in_use: "This Google account is already used by another customer account. Please contact us to join the two.",
  unavailable: "Signing in with Google is not available at the moment.",
};
export const googleProblem = (code: string | null) => (code && Object.hasOwn(GOOGLE_PROBLEMS, code) ? GOOGLE_PROBLEMS[code] : null);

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

/** What became of a code that was right. Older answers of the API are empty. */
const signedIn = z.object({ isNew: z.boolean().optional(), account: z.enum(["SAME", "JOINED", "OTHER"]).optional() }).catch({});
export function signedInText(answer: unknown): string | null {
  const { isNew, account } = signedIn.parse(answer);
  if (isNew !== undefined) return isNew ? "Your account is ready, and you are signed in." : "Welcome back! You already have an account, so you are signed in to it.";
  if (account === "JOINED") return "This number already has an account, so you are signed in to it. Google opens the same account from now on.";
  if (account === "OTHER") return "This number already has an account, so you are signed in to it. For what you ordered with your Google account, sign in with Google again.";
  return null;
}

export const otpSent = z.object({ channel: z.enum(["WHATSAPP", "SMS", "DEVELOPMENT_LOG"]), expiresInSeconds: z.number(), resendAfterSeconds: z.number() });

/** Where to go after signing in. Only ever a page of this site. */
export function safeNext(next: string | null, fallback: string): string {
  if (!next?.startsWith("/")) return fallback;
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin ? url.pathname + url.search : fallback;
}
