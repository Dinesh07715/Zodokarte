"use client";

import { useEffect, useState, type ComponentType } from "react";

/**
 * Next.js keeps a page alive after leaving it, with everything typed into it. Once it has been sent, the form
 * must be empty for the next one. `isDone` says so; it is emptied on leaving, not before their eyes.
 */
export function useFreshAfter(isDone: boolean, onLeave: () => void) {
  useEffect(() => (isDone ? onLeave : undefined), [isDone, onLeave]);
}

export function FreshForm({ form: Form }: { form: ComponentType<{ onLeave: () => void }> }) {
  const [round, setRound] = useState({ n: 0, next: () => setRound((now) => ({ ...now, n: now.n + 1 })) });
  return <Form key={round.n} onLeave={round.next} />;
}
