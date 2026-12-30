"use client";

import { useEffect, useRef, useState, type SetStateAction } from "react";
import { Button } from "@/components/form";
import { draftStore } from "@/lib/draft";

const LIFETIME_MS = 24 * 60 * 60_000;

/**
 * State of a form that outlives a reload, or leaving the page. Only in this tab, for a day at most, and gone on
 * signing out. Admin pages are drawn in the browser alone, so reading the store at once is safe.
 * `forget` is for when the form has been sent or closed.
 */
export function useDraft<T extends object>(name: string, initial: T) {
  const [store] = useState(() => draftStore<T>(`admin-${name}`, 1, { lifetimeMs: LIFETIME_MS }));
  const [first] = useState(() => ({ initial, kept: store.read() }));
  const [draft, setState] = useState<T>(first.kept ?? initial);
  const [isRestored, setIsRestored] = useState(first.kept !== null);
  const isDone = useRef(false);
  const untouched = JSON.stringify(first.initial);
  useEffect(() => {
    if (isDone.current) return;
    if (JSON.stringify(draft) === untouched) store.forget();
    else store.save(draft);
  }, [draft, store, untouched]);

  const setDraft = (next: SetStateAction<T>) => {
    isDone.current = false;
    setState(next);
  };
  const forget = () => {
    isDone.current = true;
    store.forget();
    setIsRestored(false);
  };
  const startAgain = () => {
    setDraft(first.initial);
    setIsRestored(false);
  };
  const notice = isRestored && (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md bg-sand px-4 py-2">
      <p>We kept what you had typed.</p>
      <Button variant="secondary" onClick={startAgain}>
        Clear it and start again
      </Button>
    </div>
  );
  return { draft, setDraft, forget, notice };
}
