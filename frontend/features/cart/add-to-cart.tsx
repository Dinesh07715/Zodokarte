"use client";

import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { ButtonBar } from "@/components/skeletons";
import type { ProductDetail } from "@/features/snacks/schemas";
import { rupees, whatsappLink } from "@/lib/format";
import { useCart, useCartChange } from "./api";
import { Quantity } from "./quantity";

export function AddToCart({ product, whatsapp }: { product: Pick<ProductDetail, "name" | "packaging" | "variants">; whatsapp: string | null }) {
  const { name, variants, packaging } = product;
  const [packId, setPackId] = useState((variants.find((v) => v.inStock) ?? variants[0])?.id);
  const [quantity, setQuantity] = useState(1);
  const cart = useCart();
  const add = useCartChange();
  const pack = variants.find((v) => v.id === packId);
  const delivery = cart.data?.delivery;
  const cannotTravel = !!delivery?.allowedPackaging.length && !delivery.allowedPackaging.some((kind) => packaging.includes(kind));

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (pack) add.mutate({ type: "add", variantId: pack.id, quantity }, { onSuccess: () => setQuantity(1) });
      }}
    >
      <fieldset>
        <legend className="mb-3 text-lg font-medium">Pack</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {variants.map((v) => (
            <label key={v.id} className="flex min-h-14 items-center gap-3 rounded-md border border-muted bg-white px-4 py-2 has-checked:border-green has-checked:outline-1 has-checked:outline-green">
              <input
                type="radio"
                name="pack"
                checked={v.id === packId}
                onChange={() => {
                  setPackId(v.id);
                  add.reset();
                }}
                className="size-5 accent-green"
              />
              <span>
                {v.label}, <strong className="font-semibold text-terracotta">{rupees(v.price)}</strong>
                {!v.inStock && <span className="block">Out of stock</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {cannotTravel && <p className="font-medium text-terracotta">This snack cannot be sent to {delivery.pincode}, the PIN code of your cart.</p>}
      {!cart.data && (
        <LoadState query={cart} label="your cart">
          <div className="flex flex-wrap gap-4">
            <ButtonBar className="w-36" />
            <ButtonBar />
          </div>
        </LoadState>
      )}
      <ErrorNotice error={cart.data && add.error} />
      {cart.data?.isOpen && (
        <div className="flex flex-wrap items-center gap-4">
          <Quantity label="Number of packs" value={quantity} onChange={setQuantity} />
          <Button type="submit" busy={add.isPending} disabled={!pack?.inStock}>
            {pack?.inStock ? "Add to cart" : "Out of stock"}
          </Button>
        </div>
      )}
      <div role="status">
        {add.isSuccess && (
          <p className="text-lg">
            Added to your cart. <TextLink href="/cart">See your cart</TextLink>
          </p>
        )}
      </div>
      {cart.data?.isOpen === false && (
        <div className="space-y-4">
          <p className="text-lg">Online ordering is not open yet. {whatsapp ? "Please order on WhatsApp." : "Please contact us to order."}</p>
          {whatsapp ? <ButtonLink href={whatsappLink(whatsapp, `Hi! I would like to order: ${name}, ${pack?.label ?? ""}.\nPacks:\nPIN code:`)}>Order on WhatsApp</ButtonLink> : <TextLink href="/contact">See how to contact us</TextLink>}
        </div>
      )}
    </form>
  );
}
