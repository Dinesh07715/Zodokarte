"use client";

import { useEffect, useState } from "react";

const RELOADED_AT = "reloaded-at";

/**
 * After an update of the website, a page opened before it asks for scripts that are gone. Loading the page again
 * gets the new ones. Only once a minute, in case that does not help. False too where the browser keeps nothing.
 */
function shouldReload(error: Error): boolean {
  if (error.name !== "ChunkLoadError") return false;
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) > 60_000;
  } catch {
    return false;
  }
}

export function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  const [isReloading] = useState(() => shouldReload(error));
  useEffect(() => {
    if (!isReloading) return console.error(error);
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    window.location.reload();
  }, [error, isReloading]);
  if (isReloading) return <p role="status" className="container-page py-24">Loading the page…</p>;
  return (
    <div className="container-page flex flex-col items-start gap-6 py-24">
      <h1 className="text-4xl text-green">This page could not be loaded</h1>
      <p>Please try again. If it keeps happening, quote this code: {error.digest ?? "not available"}</p>
      <button className="rounded-md bg-green px-5 py-3 font-semibold text-white" onClick={() => window.location.reload()}>
        Reload page
      </button>
    </div>
  );
}
