"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminCategories, adminProduct, requestChange, type AdminProduct } from "./api";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

export const PRODUCT_STATUS_NAMES: Record<AdminProduct["status"], string> = { DRAFT: "Draft, not public", ACTIVE: "Published", ARCHIVED: "Archived, not public" };
export const CATEGORIES_KEY = ["admin", "categories"];
export const useCategories = () => useQuery({ queryKey: CATEGORIES_KEY, queryFn: () => request(adminCategories, "GET", "/admin/product-categories") });

export function ProductsPage() {
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const query = useQuery({ queryKey: ["admin", "products"], queryFn: () => request(z.array(adminProduct), "GET", "/admin/products"), refetchOnMount: "always" });
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Products">
        <p>Snacks with their packs, prices and stock. Changes show on the website at once.</p>
      </AdminTitle>
      {isOwner && <NewProduct />}
      <LoadState query={query} label="products">
        <SimpleRowsSkeleton />
      </LoadState>
      <ul className="divide-y divide-line">
        {query.data?.map((p) => (
          <li key={p.id} className="py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href={`/admin/products/${p.id}`} className="text-lg font-semibold text-green hover:underline">
                {p.name}
              </Link>
              {p.missing.length > 0 && <PendingBadge />}
              <span className="text-muted">{PRODUCT_STATUS_NAMES[p.status]}</span>
            </div>
            {p.variants.length > 0 && <p>{p.variants.map((v) => `${v.label}: ${rupees(v.price)}, ${v.quantity - v.reserved} to sell`).join(". ")}</p>}
          </li>
        ))}
      </ul>
      {isOwner && (
        <p className="mt-10">
          <TextLink href="/admin/categories">Change the categories</TextLink>
        </p>
      )}
    </div>
  );
}

function NewProduct() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [isPending, setIsPending] = useState(false);
  const create = async () => {
    setIsPending(true);
    try {
      const { id } = await requestChange(adminProduct, "POST", "/admin/products", { name, categoryId: null, packaging: [], isFeatured: false, sortOrder: 0 });
      router.push(`/admin/products/${id}`);
    } catch (e) {
      setError(e);
    } finally {
      setIsPending(false);
    }
  };
  return (
    <form
      className="mb-8 space-y-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <div className="flex flex-wrap items-end gap-4">
        <TextField className="grow" label="New product" required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" busy={isPending}>
          Add as draft
        </Button>
      </div>
      <ErrorNotice error={error} />
    </form>
  );
}
