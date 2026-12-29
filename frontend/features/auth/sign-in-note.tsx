"use client";

import { X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

/** Outside React, because the page that said it is often left at once. */
let note: string | null = null;
const listeners = new Set<() => void>();
export function saySignedIn(text: string | null) {
  note = text;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Tells customers which account they are in now: a new one, or the one they had. */
export function SignInNote() {
  const text = useSyncExternalStore(subscribe, () => note, () => null);
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => saySignedIn(null), 20_000);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <div role="status" aria-label="Your account" className="pointer-events-none fixed inset-x-4 top-24 z-40 flex justify-center">
      {text && (
        <p className="pointer-events-auto flex max-w-lg items-start gap-3 rounded-lg bg-green py-3 pr-2 pl-5 font-medium text-white shadow-lg">
          <span className="py-2">{text}</span>
          <button type="button" aria-label="Close this message" className="grid size-11 shrink-0 place-items-center" onClick={() => saySignedIn(null)}>
            <X aria-hidden size={20} />
          </button>
        </p>
      )}
    </div>
  );
}
