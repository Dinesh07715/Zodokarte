"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 30_000;
/** Pages to read and choose on. Forms are left alone: an update of the website could reload the page under someone's hands. */
const BROWSING = /^\/($|catering$|catering\/(?!book|make-your-own)[^/]+$|categories(\/|$)|snacks(\/|$)|today-menu$)/;

/**
 * What the owner deletes or changes also leaves pages that are already open: on returning to one, and while
 * looking at it. Without this the browser keeps showing its own copy for minutes.
 */
export function KeepFresh() {
  const router = useRouter();
  const isBrowsing = BROWSING.test(usePathname());
  useEffect(() => {
    if (!isBrowsing) return;
    let last = Date.now();
    const refresh = (pause: number) => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - last < pause) return;
      last = Date.now();
      router.refresh();
    };
    const onReturn = () => refresh(2000);
    // The browser's back button can bring back a page exactly as it was left.
    const onShow = (event: PageTransitionEvent) => event.persisted && refresh(0);
    const timer = setInterval(() => refresh(EVERY_MS - 1000), EVERY_MS);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [isBrowsing, router]);
  return null;
}
