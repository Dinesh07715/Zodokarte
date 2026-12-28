"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

const KINDS = { BOOKING: { name: "Bookings", path: "bookings" }, ORDER: { name: "Snack orders", path: "orders" }, CUSTOMER: { name: "Customers", path: "customers" } } as const;
const hits = z.array(z.object({ kind: z.enum(["BOOKING", "ORDER", "CUSTOMER"]), id: z.string(), title: z.string(), detail: z.string() }));

export function SearchPage() {
  const text = useSearchParams().get("q") ?? "";
  const query = useQuery({ queryKey: ["admin", "search", text], queryFn: () => request(hits, "GET", `/admin/search?q=${encodeURIComponent(text)}`), enabled: !!text });
  return (
    <>
      <AdminTitle title={text ? `Results for “${text}”` : "Search"}>{!text && <p>Use the search at the top of the page.</p>}</AdminTitle>
      <LoadState query={query} label="results">
        <SimpleRowsSkeleton />
      </LoadState>
      {query.data?.length === 0 && <p className="text-lg">Nothing found. Try the phone number, or part of the name.</p>}
      {[...Map.groupBy(query.data ?? [], (hit) => hit.kind)].map(([kind, found]) => (
        <section key={kind} className="mb-10">
          <h2 className="mb-1 text-2xl text-green">{KINDS[kind].name}</h2>
          <ul className="divide-y divide-line">
            {found.map((hit) => (
              <li key={hit.id} className="py-3">
                <Link href={`/admin/${KINDS[kind].path}/${hit.id}`} className="text-lg font-semibold text-green hover:underline">
                  {hit.title}
                </Link>
                <span className="block text-muted">{hit.detail}</span>
              </li>
            ))}
          </ul>
          {found.length === 5 && <p className="text-muted">The newest five. Search in the list for more.</p>}
        </section>
      ))}
    </>
  );
}
