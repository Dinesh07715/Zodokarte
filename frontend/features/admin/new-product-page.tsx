"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, TextArea, TextField } from "@/components/form";
import { AdminTitle } from "./admin-shell";
import { adminProduct, requestChange, type AdminProduct } from "./api";
import { CategoryField, useProductCategoryChoice } from "./category-field";
import { FreshForm, useFreshAfter } from "./fresh-form";
import { PhotoField } from "./photo-field";
import { PackagingField } from "./product-page";

/** Everything a product needs to be sold, on one page. More packs and photographs are added on its own page. */
export const NewProductPage = () => <FreshForm form={NewProduct} />;

function NewProduct({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const category = useProductCategoryChoice();
  const [draft, setDraft] = useState({ name: "", category: "", description: "", label: "", price: "", stock: "", imageUrl: "", packaging: [] as AdminProduct["packaging"] });
  const [isAsked, setIsAsked] = useState(false);
  /** Made, though a later step may have failed. What it has by then is not sent twice. */
  const [made, setMade] = useState<AdminProduct | null>(null);
  const create = useMutation({
    mutationFn: async (isShown: boolean) => {
      const { name, description, packaging, label, price } = draft;
      let product = made;
      const send = async (...args: ["POST" | "PATCH", `/${string}`, object]) => {
        product = await requestChange(adminProduct, ...args);
        setMade(product);
        return product;
      };
      product ??= await send("POST", "/admin/products", { name, description, packaging, categoryId: await category.save(draft.category), isFeatured: false, sortOrder: 0 });
      const path = `/admin/products/${product.id}` as const;
      if (product.variants.length === 0) product = await send("POST", `${path}/variants`, { label, price, isActive: true });
      const pack = product.variants[0]!;
      if (pack.quantity === 0 && Number(draft.stock) > 0) product = await send("POST", `${path}/variants/${pack.id}/stock`, { change: Number(draft.stock) });
      if (draft.imageUrl && product.images.length === 0) product = await send("POST", `${path}/images`, { url: draft.imageUrl, alt: name });
      if (isShown) product = await send("PATCH", `${path}/status`, { status: "ACTIVE" });
      return product.id;
    },
    onSuccess: (id) => router.push(`/admin/products/${id}`),
  });
  useFreshAfter(create.isSuccess, onLeave);
  return (
    <div className="max-w-3xl">
      <AdminTitle title="Add product" />
      <form
        aria-label="Add product"
        className="space-y-10"
        onSubmit={(event) => {
          event.preventDefault();
          setIsAsked(true);
          const { value } = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          if (draft.packaging.length > 0) create.mutate(value !== "hidden");
        }}
      >
        <fieldset disabled={!!made} className="grid items-start gap-5 sm:grid-cols-2">
          <legend className="mb-4 font-display text-2xl text-green">1. About the product</legend>
          <TextField label="Name" required maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <CategoryField choice={category} value={draft.category} onChange={(value) => setDraft({ ...draft, category: value })} />
          <TextArea className="sm:col-span-2" label="Description (optional)" rows={2} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          <PackagingField value={draft.packaging} onChange={(packaging) => setDraft({ ...draft, packaging })} />
        </fieldset>
        <fieldset className="grid items-start gap-5 sm:grid-cols-3">
          <legend className="mb-4 font-display text-2xl text-green">2. Price and stock</legend>
          <TextField label="Pack" hint="Such as 250 g" required maxLength={50} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          <TextField label="Price in rupees" hint="For one pack" inputMode="decimal" required value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
          <TextField label="Packs to sell" hint="How many you have ready" inputMode="numeric" pattern="[0-9]+" required value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: e.target.value })} />
        </fieldset>
        <section>
          <h2 className="mb-4 text-2xl text-green">3. Photograph</h2>
          <PhotoField label="Photograph (optional)" folder="products" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
        </section>
        <div className="space-y-4 rounded-lg bg-sand p-6">
          {isAsked && draft.packaging.length === 0 && (
            <p role="alert" className="font-medium text-terracotta">
              Please choose how it can be packed.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={create.isPending}>
              Add product to the website
            </Button>
            <Button type="submit" value="hidden" variant="secondary" busy={create.isPending}>
              Save, but keep it hidden
            </Button>
          </div>
          <ErrorNotice error={create.error} />
        </div>
      </form>
    </div>
  );
}
