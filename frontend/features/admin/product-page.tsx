"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { use, useState } from "react";
import { Button, Checkbox, ErrorNotice, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { PACKAGING_NAMES, PACKAGINGS } from "@/features/snacks/schemas";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminProduct, useChange, useMayChange, type AdminProduct } from "./api";
import { AddMissingSizes } from "./pack-sizes";
import { PhotoField } from "./photo-field";
import { CategoryField, useProductCategoryChoice } from "./category-field";
import { DeleteButton } from "./delete-button";
import { PRODUCT_DELETED, PRODUCT_STATUS_NAMES } from "./products-page";
import { LoadState } from "@/components/loading";
import { EditorSkeleton } from "./skeletons";

type Change = ReturnType<typeof useChange<typeof adminProduct>>;
const MISSING = { PACKAGING: "how it is packed, which decides how far it can be sent", PACK: "at least one pack on sale, with its price" };

export function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isOwner = useMayChange();
  const queryKey = ["admin", "product", id];
  const path = `/admin/products/${encodeURIComponent(id)}` as const;
  const query = useQuery({ queryKey, queryFn: () => request(adminProduct, "GET", path) });
  const change = useChange(adminProduct, queryKey);
  if (!query.data) {
    return (
      <div className="max-w-3xl">
        <TextLink href="/admin/products">All products</TextLink>
        <LoadState query={query} label="product details">
          <EditorSkeleton />
        </LoadState>
      </div>
    );
  }
  const product = query.data;
  const setStatus = (status: AdminProduct["status"]) => change.mutate({ method: "PATCH", path: `${path}/status`, body: { status } });
  return (
    <div className="max-w-3xl">
      <TextLink href="/admin/products">All products</TextLink>
      <AdminTitle title={product.name}>
        <p>
          {PRODUCT_STATUS_NAMES[product.status]}. {product.status === "ACTIVE" && <TextLink href={`/snacks/${product.slug}`}>See it on the site</TextLink>}
        </p>
      </AdminTitle>
      {/* In view wherever on this long page the change was made. */}
      <div className="sticky top-20 z-10 empty:hidden">
        <ErrorNotice error={change.error} />
      </div>
      {isOwner && (
        <>
          <section aria-label="Publishing" className="my-8 space-y-4 rounded-lg bg-sand p-6">
            {product.missing.length > 0 && (
              <p>
                <PendingBadge /> Before customers can see it, please add {product.missing.map((m) => MISSING[m]).join(" and ")}.
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {product.status !== "ACTIVE" && (
                <Button disabled={product.missing.length > 0} busy={change.isPending} onClick={() => setStatus("ACTIVE")}>
                  Show on the website
                </Button>
              )}
              {product.status !== "DRAFT" && (
                <Button variant="secondary" busy={change.isPending} onClick={() => setStatus("DRAFT")}>
                  Hide
                </Button>
              )}
              <DeleteButton name={product.name} path={path} backTo="/admin/products">{PRODUCT_DELETED}</DeleteButton>
            </div>
          </section>
          <DetailsForm product={product} busy={change.isPending} onSave={(body) => change.mutate({ method: "PUT", path, body })} />
        </>
      )}

      <section className="mt-12">
        <h2 className="mb-3 text-2xl text-green">Packs, prices and stock</h2>
        <ul className="divide-y divide-line">
          {product.variants.map((variant) => (
            <li key={variant.id} className="space-y-4 py-5">
              {isOwner ? (
                <VariantForm key={`${variant.label} ${variant.price} ${variant.isActive}`} variant={variant} busy={change.isPending} onSave={(body) => change.mutate({ method: "PUT", path: `${path}/variants/${variant.id}`, body })} />
              ) : (
                <p className="text-lg font-medium">
                  {variant.label}, {rupees(variant.price)}
                </p>
              )}
              <StockForm variant={variant} path={path} change={change} />
              {isOwner && <DeleteButton name={`${variant.label} of ${product.name}`} path={`${path}/variants/${variant.id}`}>{PRODUCT_DELETED}</DeleteButton>}
            </li>
          ))}
        </ul>
        {isOwner && <AddMissingSizes product={product} queryKey={queryKey} />}
        {isOwner && (
          <div className="mt-4 rounded-lg bg-sand p-6">
            <h3 className="mb-3 text-xl text-green">Add another pack</h3>
            <VariantForm key={product.variants.length} busy={change.isPending} onSave={(body) => change.mutate({ method: "POST", path: `${path}/variants`, body })} />
          </div>
        )}
      </section>

      {isOwner && (
        <section className="mt-12">
          <h2 className="mb-2 text-2xl text-green">Photographs</h2>
          <p className="mb-5 text-lg text-muted">Only your own photographs of this product. Without one, the product is shown without a picture.</p>
          <ul className="mb-6 grid gap-4 sm:grid-cols-3">
            {product.images.map((image) => (
              <li key={image.id} className="space-y-2">
                <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-sand">
                  <Image src={image.url} alt={image.alt} fill sizes="250px" className="object-cover" />
                </div>
                <Button variant="danger" busy={change.isPending} onClick={() => change.mutate({ method: "DELETE", path: `${path}/images/${image.id}` })} aria-label={`Remove ${image.alt}`}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <ImageForm key={product.images.length} busy={change.isPending} onAdd={(body) => change.mutate({ method: "POST", path: `${path}/images`, body })} />
        </section>
      )}
    </div>
  );
}

function DetailsForm({ product, busy, onSave }: { product: AdminProduct; busy: boolean; onSave: (body: object) => void }) {
  const category = useProductCategoryChoice();
  const saving = useMutation({ mutationFn: category.save });
  const [draft, setDraft] = useState({
    name: product.name,
    description: product.description ?? "",
    ingredients: product.ingredients ?? "",
    categoryId: product.categoryId ?? "",
    packaging: product.packaging,
    isFeatured: product.isFeatured,
    sortOrder: String(product.sortOrder),
  });
  return (
    <form
      className="grid items-start gap-5 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        saving.mutate(draft.categoryId, {
          onSuccess: (categoryId) => {
            setDraft((now) => ({ ...now, categoryId: categoryId ?? "" }));
            onSave({ ...draft, categoryId, sortOrder: Number(draft.sortOrder) });
          },
        });
      }}
    >
      <TextField label="Name" required maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <CategoryField choice={category} value={draft.categoryId} onChange={(categoryId) => setDraft({ ...draft, categoryId })} />
      <TextArea className="sm:col-span-2" label="Description (optional)" maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <TextArea className="sm:col-span-2" label="Ingredients (optional)" hint="Include anything people may be allergic to, such as peanuts or sesame." maxLength={2000} value={draft.ingredients} onChange={(e) => setDraft({ ...draft, ingredients: e.target.value })} />
      <PackagingField value={draft.packaging} onChange={(packaging) => setDraft({ ...draft, packaging })} />
      <Checkbox label="Show on the home page" checked={draft.isFeatured} onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })} />
      <TextField label="Position in the list" hint="Lowest first" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
      <div className="space-y-4 sm:col-span-2">
        <ErrorNotice error={saving.error} />
        <Button type="submit" busy={busy || saving.isPending}>
          Save product
        </Button>
      </div>
    </form>
  );
}

export const PackagingField = ({ value, onChange }: { value: AdminProduct["packaging"]; onChange: (value: AdminProduct["packaging"]) => void }) => (
  <div role="group" aria-label="Can be packed as" className="sm:col-span-2">
    <p className="font-medium">Can be packed as</p>
    <p className="text-muted">This decides how far it can be sent.</p>
    <div className="flex flex-wrap gap-x-8">
      {PACKAGINGS.map((kind) => (
        <Checkbox key={kind} label={PACKAGING_NAMES[kind]} checked={value.includes(kind)} onChange={(e) => onChange(PACKAGINGS.filter((k) => (k === kind ? e.target.checked : value.includes(k))))} />
      ))}
    </div>
  </div>
);

function VariantForm({ variant, busy, onSave }: { variant?: AdminProduct["variants"][number]; busy: boolean; onSave: (body: object) => void }) {
  const [draft, setDraft] = useState({ label: variant?.label ?? "", price: variant?.price ?? "", isActive: variant?.isActive ?? true });
  const isChanged = !variant || draft.label !== variant.label || draft.price !== variant.price || draft.isActive !== variant.isActive;
  return (
    <form
      className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_7rem_8rem]"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <TextField label="Pack, such as 10 pieces" required maxLength={50} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
      <TextField label="Price in rupees" inputMode="decimal" required value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
      <Checkbox label="On sale" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
      {isChanged && (
        <Button type="submit" variant={variant ? "primary" : "secondary"} busy={busy} aria-label={variant && `Save ${variant.label}`}>
          {variant ? "Save" : "Add pack"}
        </Button>
      )}
    </form>
  );
}

function StockForm({ variant, path, change }: { variant: AdminProduct["variants"][number]; path: `/${string}`; change: Change }) {
  const mayChange = useMayChange();
  const [amount, setAmount] = useState("");
  const send = (sign: 1 | -1) => change.mutate({ method: "POST", path: `${path}/variants/${variant.id}/stock`, body: { change: sign * Number(amount) } }, { onSuccess: () => setAmount("") });
  const isValid = Number(amount) > 0;
  return (
    <div role="group" aria-label={`Stock of ${variant.label}`} className="flex flex-wrap items-end gap-3">
      <p className="mr-4 pb-3">
        <strong className="font-semibold">{variant.quantity - variant.reserved}</strong> to sell
        {variant.reserved > 0 && <span className="text-muted">, {variant.reserved} set aside for orders</span>}
      </p>
      {mayChange && <>
      <TextField className="w-28" label="Packs" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
      <Button variant="secondary" disabled={!isValid} busy={change.isPending} onClick={() => send(1)}>
        Add to stock
      </Button>
      <Button variant="secondary" disabled={!isValid} busy={change.isPending} onClick={() => send(-1)}>
        Take out
      </Button>
      </>}
    </div>
  );
}

function ImageForm({ busy, onAdd }: { busy: boolean; onAdd: (body: object) => void }) {
  const [draft, setDraft] = useState({ url: "", alt: "" });
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(draft);
      }}
    >
      <PhotoField label="New photograph" folder="products" required value={draft.url} onChange={(url) => setDraft((now) => ({ ...now, url }))} />
      <TextField label="What the photograph shows" hint="Read out to people who cannot see it" required maxLength={200} value={draft.alt} onChange={(e) => setDraft({ ...draft, alt: e.target.value })} />
      <Button type="submit" variant="secondary" disabled={!draft.url} busy={busy} className="sm:justify-self-start">
        Add photograph
      </Button>
    </form>
  );
}
