"use client";

import { Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

/** The result is in the list further down, which the page then moves to. */
export function SnackSearch() {
  const router = useRouter();
  const params = useSearchParams();
  const search = params.get("search") ?? "";
  return (
    <form
      // Emptied when the filters are cleared.
      key={search}
      role="search"
      aria-label="Snacks"
      className="mx-auto mt-4 flex max-w-xl items-center rounded-full border border-muted bg-white p-1 pl-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-terracotta"
      onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams(params);
        const typed = String(new FormData(event.currentTarget).get("search")).trim();
        if (typed) next.set("search", typed);
        else next.delete("search");
        router.push(`/snacks${next.size > 0 ? `?${next}` : ""}#snacks-list`);
      }}
    >
      <Search aria-hidden size={20} className="shrink-0 text-muted" />
      <input type="search" name="search" aria-label="Search snacks" placeholder="Search for a snack" maxLength={100} defaultValue={search} className="min-h-10 min-w-0 grow bg-transparent px-3 outline-none placeholder:text-muted" />
      <button type="submit" className="min-h-10 rounded-full bg-green px-5 font-semibold text-white hover:bg-charcoal">
        Search
      </button>
    </form>
  );
}
