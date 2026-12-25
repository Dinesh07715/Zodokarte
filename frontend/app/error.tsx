"use client";

import { useEffect } from "react";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-start justify-center gap-6 px-6">
      <h1 className="text-4xl text-green">This page could not be loaded</h1>
      <p>Please try again. If it keeps happening, quote this code: {error.digest ?? "not available"}</p>
      <button className="rounded-md bg-green px-5 py-3 font-semibold text-white" onClick={() => window.location.reload()}>
        Reload page
      </button>
    </main>
  );
}
