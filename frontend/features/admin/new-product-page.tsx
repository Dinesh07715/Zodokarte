"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, TextArea, TextField } from "@/components/form";
import { AdminTitle } from "./admin-shell";
import { adminProduct, requestChange, type AdminProduct } from "./api";
import { CategoryField, useProductCategoryChoice } from "./category-field";
import { FreshForm, useFreshAfter } from "./fresh-form";
import { addPacks, hasPack, PackSizes, SIZES, type Packs } from "./pack-sizes";
import { PhotoField } from "./photo-field";
import { useDraft } from "./use-draft";
import { PackagingField } from "./product-page";

/** Everything a product needs to be sold, on one page. More packs and photographs are added on its own page. */
export const NewProductPage = () => <FreshForm form={NewProduct} />;

function NewProduct({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const category = useProductCategoryChoice();
  const { draft, setDraft, forget, notice } = useDraft("product-new", {
    name: "",
    category: "",
    description: "",
    packs: {} as Packs,
    imageUrl: "",
    packaging: [] as AdminProduct["packaging"],
    /** Made, though a later step may have failed. What it has by then is not sent twice. */
    made: null as AdminProduct | null,
  });
  const { made } = draft;
  const [isAsked, setIsAsked] = useState(false);
  const create = useMutation({
    mutationFn: async (isShown: boolean) => {
      const { name, description, packaging, packs } = draft;
      let product = made;
      const send = async (...args: ["POST" | "PATCH", `/${string}`, object]) => {
        const answer = await requestChange(adminProduct, ...args);
        product = answer;
        setDraft((now) => ({ ...now, made: answer }));
        return answer;
      };
      product ??= await send("POST", "/admin/products", { name, description, packaging, categoryId: await category.save(draft.category), isFeatured: false, sortOrder: 0 });
      const path = `/admin/products/${product.id}` as const;
      product = await addPacks(product, packs, send);
      if (draft.imageUrl && product.images.length === 0) product = await send("POST", `${path}/images`, { url: draft.imageUrl, alt: name });
      if (isShown) product = await send("PATCH", `${path}/status`, { status: "ACTIVE" });
      return product.id;
    },
    onSuccess: (id) => {
      forget();
      router.push(`/admin/products/${id}`);
    },
  });
  useFreshAfter(create.isSuccess, onLeave);
  return (
    <div className="max-w-3xl">
      <AdminTitle title="Add product" />
      {notice}
      <form
        aria-label="Add product"
        className="space-y-10"
        onSubmit={(event) => {
          event.preventDefault();
          setIsAsked(true);
          const { value } = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          if (draft.packaging.length > 0 && hasPack(draft.packs)) create.mutate(value !== "hidden");
        }}
      >
        <fieldset disabled={!!made} className="grid items-start gap-5 sm:grid-cols-2">
          <legend className="mb-4 font-display text-2xl text-green">1. About the product</legend>
          <TextField label="Name" required maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <CategoryField choice={category} value={draft.category} onChange={(value) => setDraft({ ...draft, category: value })} />
          <TextArea className="sm:col-span-2" label="Description (optional)" rows={2} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          <PackagingField value={draft.packaging} onChange={(packaging) => setDraft({ ...draft, packaging })} />
        </fieldset>
        <fieldset>
          <legend className="mb-1 font-display text-2xl text-green">2. Sizes, prices and stock</legend>
          <p className="text-muted">Customers see every size that has a price. Leave a size empty if you do not sell it.</p>
          <PackSizes sizes={SIZES} value={draft.packs} onChange={(packs) => setDraft({ ...draft, packs })} />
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
          {isAsked && !hasPack(draft.packs) && (
            <p role="alert" className="font-medium text-terracotta">
              Please enter the price of at least one size.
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
