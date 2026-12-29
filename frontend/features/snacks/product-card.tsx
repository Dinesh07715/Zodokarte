"use client";

import { Cookie } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice } from "@/components/form";
import { LinkHint } from "@/components/link-hint";
import { TextLink } from "@/components/section";
import { useCart, useCartChange } from "@/features/cart/api";
import { Quantity } from "@/features/cart/quantity";
import { rupees } from "@/lib/format";
import { exampleProductPhoto } from "./example-photos";
import { PackChoice, usePack } from "./pack-choice";
import type { Product } from "./schemas";

/** One snack, which can be put in the cart without opening its page. */
export function ProductCard({ product }: { product: Product }) {
  const { slug, name, category, variants } = product;
  const href = `/snacks/${slug}`;
  const titleId = useId();
  const [pack, choosePack] = usePack(variants);
  const [quantity, setQuantity] = useState(1);
  const cart = useCart();
  const add = useCartChange();
  // An older API does not send the packs. Online ordering may also be closed.
  const canOrder = pack && cart.data?.isOpen !== false;
  return (
    <li className="flex flex-col rounded-lg border border-line bg-white p-2 text-charcoal sm:p-3">
      <Link href={href} aria-hidden tabIndex={-1} className="group relative block aspect-square overflow-hidden rounded-md bg-sand">
        <ProductPicture product={product} />
      </Link>
      <h3 id={titleId} className="mt-2 text-base leading-tight text-green sm:text-lg">
        <Link href={href} className="relative hover:underline">
          {name}
          <LinkHint />
        </Link>
      </h3>
      {category && <p className="text-sm text-muted">{category}</p>}
      <p className="text-base font-semibold text-terracotta">
        {!pack && product.packs.length > 1 && "From "}
        {rupees(pack?.price ?? product.fromPrice)}
        {!pack && <span className="font-normal text-charcoal"> for {product.packs[0]}</span>}
      </p>
      {canOrder ? (
        <form
          aria-labelledby={titleId}
          className="mt-auto space-y-1.5 pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate({ type: "add", variantId: pack.id, quantity }, { onSuccess: () => setQuantity(1) });
          }}
        >
          <PackChoice
            isSmall
            variants={variants}
            value={pack.id}
            onChange={(id) => {
              choosePack(id);
              add.reset();
            }}
          />
          <div className="flex gap-2">
            {pack.inStock && <Quantity isSmall label={`Packs of ${name}`} name={name} value={quantity} onChange={setQuantity} />}
            <Button type="submit" busy={add.isPending} disabled={!pack.inStock} aria-label={pack.inStock ? `Add ${name} to the cart` : undefined} className="min-h-9! grow px-1! py-1! text-base">
              {pack.inStock ? "Add" : "Out of stock"}
            </Button>
          </div>
          <div role="status">
            {add.isSuccess && (
              <p>
                Added. <TextLink href="/cart">See your cart</TextLink>
              </p>
            )}
          </div>
          <ErrorNotice error={add.error} />
        </form>
      ) : (
        <div className="mt-auto pt-2">
          {!product.inStock && <p className="mb-2 font-semibold">Out of stock</p>}
          <ButtonLink href={href} className="min-h-9! w-full px-2! py-1!" aria-label={`See ${name}`}>
            See more
          </ButtonLink>
        </div>
      )}
    </li>
  );
}

export function ProductPicture({ product, sizes = "(min-width: 1024px) 200px, 50vw", preload }: { product: Pick<Product, "name" | "image">; sizes?: string; preload?: boolean }) {
  const example = exampleProductPhoto(product.name);
  const className = "object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none";
  if (product.image) return <Image src={product.image.url} alt={product.image.alt} fill sizes={sizes} preload={preload} className={className} />;
  if (!example)
    return (
      <span className="grid size-full place-items-center bg-green text-white">
        <Cookie aria-hidden className="size-1/4" />
      </span>
    );
  return (
    <>
      <Image src={example} alt="" fill sizes={sizes} preload={preload} className={className} />
      <span className="absolute bottom-0 left-0 rounded-tr-md bg-white px-1.5 text-xs text-charcoal">Example photo</span>
    </>
  );
}
