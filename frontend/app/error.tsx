"use client";

import { useEffect } from "react";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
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
