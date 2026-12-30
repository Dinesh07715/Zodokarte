/** What somebody has filled in, kept while they sign in, reload or look at another page. By default only in this tab, and not for long. */
const PREFIX = "draft-";
const LIFETIME_MS = 30 * 60_000;
/** For long forms: also after the tab was closed. Whoever uses this needs a way to clear it. */
export const FOR_A_DAY = { lifetimeMs: 24 * 60 * 60_000, isShared: true };

export interface DraftStore<T> {
  save: (draft: T) => void;
  read: () => T | null;
  forget: () => void;
}

/** The API checks every value again, so a draft needs no trust, only the right shape: raise `version` when that changes. */
export function draftStore<T extends object>(name: string, version: number, { lifetimeMs = LIFETIME_MS, isShared = false } = {}): DraftStore<T> {
  const key = `${PREFIX}${name}-${version}`;
  /** Not read before it is used: a browser can refuse, and the server has none. */
  const storage = () => (isShared ? localStorage : sessionStorage);
  const quietly = <R>(act: () => R): R | null => {
    try {
      return act();
    } catch {
      return null; // Without storage the customer enters the details again.
    }
  };
  return {
    save: (draft) => void quietly(() => storage().setItem(key, JSON.stringify({ draft, until: Date.now() + lifetimeMs }))),
    read: () =>
      quietly(() => {
        const kept = JSON.parse(storage().getItem(key) ?? "null") as { draft: T; until: number } | null;
        return kept && kept.until > Date.now() ? kept.draft : null;
      }),
    forget: () => void quietly(() => storage().removeItem(key)),
  };
}

/** Tells those that also hold a draft in memory. */
export const DRAFTS_FORGOTTEN = "drafts-forgotten";
/** On signing out: the next person at this device must not find them. */
export function forgetDrafts(): void {
  try {
    for (const storage of [sessionStorage, localStorage]) for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key);
  } catch {
    // Nothing was stored either.
  }
  window.dispatchEvent(new Event(DRAFTS_FORGOTTEN));
}
