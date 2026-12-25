"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Loading, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminCategories, adminProduct, useChange, type AdminCategory, type AdminProduct } from "./api";

export const PRODUCT_STATUS_NAMES: Record<AdminProduct["status"], string> = { DRAFT: "Draft, not public", ACTIVE: "Published", ARCHIVED: "Archived, not public" };
const CATEGORIES_KEY = ["admin", "categories"];
export const useCategories = () => useQuery({ queryKey: CATEGORIES_KEY, queryFn: () => request(adminCategories, "GET", "/admin/product-categories") });

export function ProductsPage() {
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const query = useQuery({ queryKey: ["admin", "products"], queryFn: () => request(z.array(adminProduct), "GET", "/admin/products"), refetchOnMount: "always" });
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Products">
        <p>Snacks with their packs, prices and stock. Changes reach the public pages within about a minute; prices in carts change at once.</p>
      </AdminTitle>
      {isOwner && <NewProduct />}
      {query.isPending && <Loading />}
      <ErrorNotice error={query.error} />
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
      {isOwner && <Categories />}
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
      const { id } = await request(adminProduct, "POST", "/admin/products", { name, categoryId: null, packaging: [], isFeatured: false, sortOrder: 0 });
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

function Categories() {
  const query = useCategories();
  const add = useChange(adminCategories, CATEGORIES_KEY);
  const [name, setName] = useState("");
  return (
    <section className="mt-14">
      <h2 className="mb-2 text-2xl text-green">Categories</h2>
      <p className="mb-5 text-lg text-muted">Hiding a category also hides its products.</p>
      <ErrorNotice error={query.error} />
      <ul className="divide-y divide-line">
        {query.data?.map((category) => (
          <CategoryRow key={JSON.stringify(category)} category={category} />
        ))}
      </ul>
      <form
        className="mt-6 flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate({ method: "POST", path: "/admin/product-categories", body: { name, isActive: true, sortOrder: query.data?.length ?? 0 } }, { onSuccess: () => setName("") });
        }}
      >
        <TextField className="grow" label="New category" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" busy={add.isPending}>
          Add category
        </Button>
      </form>
      <ErrorNotice error={add.error} />
    </section>
  );
}

function CategoryRow({ category: { id, productCount, ...saved } }: { category: AdminCategory }) {
  const [draft, setDraft] = useState({ ...saved, sortOrder: String(saved.sortOrder) });
  const change = useChange(adminCategories, CATEGORIES_KEY);
  const isChanged = draft.name !== saved.name || draft.isActive !== saved.isActive || draft.sortOrder !== String(saved.sortOrder);
  return (
    <li className="py-4">
      <form
        className="grid items-end gap-4 sm:grid-cols-[2fr_6rem_1fr_7rem]"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PUT", path: `/admin/product-categories/${id}`, body: { ...draft, sortOrder: Number(draft.sortOrder) } });
        }}
      >
        <TextField label={`Category name (${productCount} ${productCount === 1 ? "product" : "products"})`} required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Position" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
        <Checkbox label="Shown" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
        {isChanged && (
          <Button type="submit" busy={change.isPending} aria-label={`Save ${saved.name}`}>
            Save
          </Button>
        )}
      </form>
      <ErrorNotice error={change.error} />
    </li>
  );
}
