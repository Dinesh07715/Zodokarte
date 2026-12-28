"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { RequestError } from "@/lib/browser-api";

/** Free hosting puts the server to sleep. Say so before anyone thinks that the page is stuck. */
const SLOW_AFTER = 8000;
const SLOW = "This takes longer than usual. The server may be waking up, which can take a minute.";
/** Faster answers than this never show a skeleton. The same as in the utility `appear-late`. */
const DELAY = 250;
const OFFLINE = new RequestError(0, "OFFLINE", "You seem to be offline. Check your internet connection and try again.");

/**
 * When a skeleton was last taken away. One that follows at once, such as after the sign-in check, does not wait again.
 * Pages built ahead bring one along, which people have been looking at before any of this runs.
 */
let lastRemovedAt = typeof document !== "undefined" && document.querySelector("[data-loading]") ? Infinity : -Infinity;

/** Fades in what takes the place of a skeleton, and nothing that was there before. */
function fadeInReplacement(skeleton: HTMLElement) {
  const { previousElementSibling: before, parentElement: parent } = skeleton;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // By then React has put the new content in place, and nothing of it has been painted.
  queueMicrotask(() => {
    if (!parent?.isConnected) return;
    let next = before?.parentElement === parent ? before.nextElementSibling : parent.firstElementChild;
    for (; next; next = next.nextElementSibling) next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  });
}

/** A skeleton below one line that says what is loading. It takes up its room at once and can be seen a moment later, even before any script runs. */
export function LoadingArea({ label, children }: { label: string; children?: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"early" | "shown" | "slow">("early");
  useLayoutEffect(() => {
    const skeleton = area.current!;
    const since = performance.now();
    const delay = since - lastRemovedAt < 100 ? 0 : DELAY;
    skeleton.style.setProperty("--appear-delay", `${delay}ms`);
    const show = setTimeout(() => setPhase("shown"), delay);
    const slow = setTimeout(() => setPhase("slow"), SLOW_AFTER);
    return () => {
      clearTimeout(show);
      clearTimeout(slow);
      if (performance.now() - since < delay) return;
      lastRemovedAt = performance.now();
      fadeInReplacement(skeleton);
    };
  }, []);
  return (
    <div ref={area} data-loading className="min-w-0">
      {/* Always there: screen readers announce text that appears in it. */}
      <p role="status" className="sr-only">{phase !== "early" && `Loading ${label}…`} {phase === "slow" && SLOW}</p>
      <div aria-hidden className="appear-late">
        <p className="flex items-center gap-2.5 font-medium text-green">
          <LoaderCircle size={20} className="shrink-0 motion-safe:animate-spin" />
          Loading {label}…
        </p>
        {phase === "slow" && <p className="mt-1 text-muted">{SLOW}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </div>
  );
}

type Query = Pick<UseQueryResult<unknown>, "isPending" | "isFetching" | "error" | "fetchStatus" | "refetch">;

/** No answer, or none to be expected: without a connection the request waits, so nothing would ever end the loading. */
export const hasFailed = (query: Pick<Query, "isPending" | "error" | "fetchStatus">) => !!query.error || (query.isPending && query.fetchStatus === "paused");

/** Where data is still to come: the skeleton given as children, or what went wrong with a way to try again. Otherwise nothing. */
export function LoadState({ query, label, children }: { query: Query; label: string; children?: ReactNode }) {
  if (hasFailed(query)) {
    return (
      <div className="mb-6 max-w-3xl">
        <ErrorNotice error={query.error ?? OFFLINE}>
          <Button variant="secondary" className="mt-4" busy={query.isFetching} onClick={() => void query.refetch()}>
            Retry
          </Button>
        </ErrorNotice>
      </div>
    );
  }
  if (!query.isPending || query.fetchStatus === "idle") return null;
  return <LoadingArea label={label}>{children}</LoadingArea>;
}
