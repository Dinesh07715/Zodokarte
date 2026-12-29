"use client";

import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { ButtonBar } from "@/components/skeletons";
import { PackChoice, usePack } from "@/features/snacks/pack-choice";
import type { ProductDetail } from "@/features/snacks/schemas";
import { rupees, whatsappLink } from "@/lib/format";
import { useCart, useCartChange } from "./api";
import { Quantity } from "./quantity";

export function AddToCart({ product, whatsapp }: { product: Pick<ProductDetail, "name" | "packaging" | "variants">; whatsapp: string | null }) {
  const { name, variants, packaging } = product;
  const [pack, choosePack] = usePack(variants);
  const [quantity, setQuantity] = useState(1);
  const cart = useCart();
  const add = useCartChange();
  const delivery = cart.data?.delivery;
  const cannotTravel = !!delivery?.allowedPackaging.length && !delivery.allowedPackaging.some((kind) => packaging.includes(kind));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pack) add.mutate({ type: "add", variantId: pack.id, quantity }, { onSuccess: () => setQuantity(1) });
      }}
    >
      {pack && <p className="text-2xl font-semibold text-terracotta">{rupees(pack.price)}</p>}
      <PackChoice
        variants={variants}
        value={pack?.id}
        onChange={(id) => {
          choosePack(id);
          add.reset();
        }}
      />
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
