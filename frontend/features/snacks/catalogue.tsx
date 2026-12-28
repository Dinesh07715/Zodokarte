"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, Select, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { ProductsSkeleton } from "@/components/site-skeletons";
import { request } from "@/lib/browser-api";
import { ProductGrid } from "./product-grid";
import { distance, product, type Category, type DeliveryZone, type Product } from "./schemas";

const FILTERS = ["search", "category", "packaging", "inStock", "sort"] as const;

const countOf = (products: Product[]) => `${products.length} ${products.length === 1 ? "snack" : "snacks"}`;

/** Search, filters and sorting live in the address, so that a result can be shared and the back button works. */
export function Catalogue({ products, categories, zones }: { products: Product[]; categories: Category[]; zones: DeliveryZone[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const current = Object.fromEntries(FILTERS.map((key) => [key, params.get(key) ?? ""])) as Record<(typeof FILTERS)[number], string>;
  const [search, setSearch] = useState(current.search);
  const query = new URLSearchParams(Object.entries(current).filter(([, value]) => value)).toString();
  const found = useQuery({
    queryKey: ["products", query],
    queryFn: () => request(z.array(product), "GET", `/snacks/products?${query}`),
    enabled: query !== "",
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof current>) => {
    const next = new URLSearchParams(Object.entries({ ...current, ...change }).filter(([, value]) => value)).toString();
    router.replace(next ? `/snacks?${next}` : "/snacks", { scroll: false });
  };
  const shown = query ? found.data : products;

  return (
    <div className="space-y-8">
      <form
        role="search"
        aria-label="Snacks"
        className="grid items-end gap-4 rounded-lg bg-sand p-5 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          set({ search: search.trim() });
        }}
      >
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
          <TextField className="grow" label="Search snacks" type="search" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit">Search</Button>
        </div>
        <Select label="Category" value={current.category} onChange={(e) => set({ category: e.target.value })}>
          <option value="">All</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="Distance from our kitchen" value={current.packaging} onChange={(e) => set({ packaging: e.target.value })}>
          <option value="">Any</option>
          {zones.map((z) => (
            <option key={z.name} value={z.allowedPackaging.join(",")}>
              {distance(z)}
            </option>
          ))}
        </Select>
        <Select label="Sort by" value={current.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="">Our order</option>
          <option value="price-low">Price, lowest first</option>
          <option value="price-high">Price, highest first</option>
          <option value="name">Name</option>
        </Select>
        <Checkbox label="In stock only" checked={current.inStock === "true"} onChange={(e) => set({ inStock: e.target.checked ? "true" : "" })} />
      </form>
      <div className="flex min-h-12 flex-wrap items-center gap-4">
        <div role="status">
          <h2 className="text-2xl text-green">{shown ? countOf(shown) : found.isPending ? "Searching…" : "No result"}</h2>
        </div>
        {query && (
          <Button
            variant="secondary"
            onClick={() => {
              setSearch("");
              router.replace("/snacks", { scroll: false });
            }}
          >
            Clear search and filters
          </Button>
        )}
      </div>
      {query && (
        <LoadState query={found} label="products">
          <ProductsSkeleton />
        </LoadState>
      )}
      {shown?.length === 0 && <p className="text-lg">Nothing matches. Try fewer words or another filter.</p>}
      {shown && <ProductGrid products={shown} zones={zones} />}
    </div>
  );
}
