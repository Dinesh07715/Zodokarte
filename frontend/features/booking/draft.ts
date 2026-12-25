import type { CheckedEvent } from "./event-form";

/** What the wizard knows, kept while the customer is away at Google. Only in this tab, and not for long. */
interface Draft {
  event: CheckedEvent;
  menuSlug: string;
  swaps: Record<string, string>;
  addonIds: string[];
}
const KEY = "booking-draft";
const LIFETIME_MS = 30 * 60_000;

export function saveDraft(draft: Draft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...draft, until: Date.now() + LIFETIME_MS }));
  } catch {
    // Without storage the customer enters the details again.
  }
}

/** The API checks every value again before it books, so a draft needs no trust, only the right shape. */
export function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as (Draft & { until: number }) | null;
    return draft && draft.until > Date.now() ? draft : null;
  } catch {
    return null;
  }
}

export function forgetDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored either.
  }
}
