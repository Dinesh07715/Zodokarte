"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { adminProduct, type AdminProduct } from "./api";
import { useCategories } from "./category-field";
import { DeleteButton } from "./delete-button";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

export const PRODUCT_STATUS_NAMES: Record<AdminProduct["status"], string> = { DRAFT: "Hidden", ACTIVE: "On the website", ARCHIVED: "Archived, hidden" };

export const PRODUCT_DELETED = "Orders already made stay, with their packs and prices.";
const NO_CATEGORY = "No category";

export function ProductsPage() {
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const query = useQuery({ queryKey: ["admin", "products"], queryFn: () => request(z.array(adminProduct), "GET", "/admin/products"), refetchOnMount: "always" });
  const categories = useCategories();
  const names = new Map(categories.data?.map(({ id, name }) => [id, name]));
  const byCategory = [...Map.groupBy(query.data ?? [], (p) => names.get(p.categoryId ?? "") ?? NO_CATEGORY)].sort(([a], [b]) => Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY));
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 max-sm:mb-8">
        <AdminTitle title="Snack products">
          <p>Snacks with their price and stock. Changes show on the website at once.</p>
        </AdminTitle>
        {isOwner && <ButtonLink href="/admin/products/new">Add product</ButtonLink>}
      </div>
      <LoadState query={query} label="products">
        <SimpleRowsSkeleton />
      </LoadState>
      {query.data?.length === 0 && <p className="text-lg">No products yet.</p>}
      {/* Without their names the products would jump from group to group. */}
      {!categories.isPending &&
        byCategory.map(([category, products]) => (
          <section key={category} className="mb-10">
            <h2 className="mb-1 text-2xl text-green">{category}</h2>
            <ul className="divide-y divide-line">
              {products.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
                  <div>
                    <Link href={`/admin/products/${p.id}`} className="text-lg font-semibold text-green hover:underline">
                      {p.name}
                    </Link>
                    {p.variants.length > 0 && <p>{p.variants.map((v) => `${v.label}: ${rupees(v.price)}, ${v.quantity - v.reserved} to sell`).join(". ")}</p>}
                  </div>
                  <span className={`ml-auto ${p.status === "ACTIVE" ? "text-muted" : "font-semibold text-terracotta"}`}>{PRODUCT_STATUS_NAMES[p.status]}</span>
                  {isOwner && <DeleteButton name={p.name} path={`/admin/products/${p.id}`}>{PRODUCT_DELETED}</DeleteButton>}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
