"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { CartSkeleton } from "@/components/site-skeletons";
import { rupees } from "@/lib/format";
import { useCart, useCartChange, type Cart, type CartItem } from "./api";
import { Quantity } from "./quantity";

export function CartPage() {
  const cart = useCart();
  if (!cart.data) {
    return (
      <LoadState query={cart} label="your cart">
        <CartSkeleton />
      </LoadState>
    );
  }
  const { items, isOpen, delivery } = cart.data;
  // The address can also be given at the checkout, which works out the delivery from it.
  const canContinue = cart.data.canCheckout || (isOpen && !delivery && !items.some((i) => i.problem));
  if (items.length === 0) {
    return (
      <div>
        <p className="mb-5 text-lg">Your cart is empty.</p>
        <ButtonLink href="/snacks">See our snacks</ButtonLink>
      </div>
    );
  }
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.6fr_1fr]">
      <ul className="divide-y divide-line border-y border-line">
        {items.map((item) => (
          <Item key={item.variantId} item={item} pincode={delivery?.pincode} isOpen={isOpen} />
        ))}
      </ul>
      <section aria-labelledby="summary" className="space-y-6 rounded-lg bg-sand p-6">
        <h2 id="summary" className="text-2xl text-green">
          Delivery and total
        </h2>
        <PincodeForm key={delivery?.pincode} delivery={delivery} />
        <OrderTotal subtotal={cart.data.subtotal} charge={delivery?.charge ?? null} total={cart.data.total} />
        {isOpen && isShort(delivery) && (
          <p className="font-medium text-terracotta">
            {minimumText(delivery)} <TextLink href="/snacks">Add more snacks</TextLink>
          </p>
        )}
        {items.some((i) => i.problem) && <p className="font-medium text-terracotta">Please change or remove the items marked in your cart to continue.</p>}
        {!isOpen && <p>Online ordering is not open at the moment.</p>}
        {canContinue && (
          <ButtonLink href="/checkout" className="w-full">
            Continue to checkout
          </ButtonLink>
        )}
      </section>
    </div>
  );
}

function problemText({ problem, available }: CartItem, pincode?: string): string | null {
  if (problem === "UNAVAILABLE") return "No longer on sale";
  if (problem === "OUT_OF_STOCK") return "Out of stock";
  if (problem === "NOT_ENOUGH_STOCK") return `Only ${available} left`;
  return problem && `Cannot be sent to ${pincode}`;
}

function Item({ item, pincode, isOpen }: { item: CartItem; pincode?: string; isOpen: boolean }) {
  const change = useCartChange();
  const set = (quantity: number) => change.mutate({ type: "set", variantId: item.variantId, quantity });
  const problem = problemText(item, pincode);
  const title = `${item.name}, ${item.pack}`;
  return (
    <li className="flex gap-4 py-5">
      {item.image && (
        <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-sand">
          <Image src={item.image.url} alt="" fill sizes="80px" className="object-cover" />
        </div>
      )}
      <div className="grow">
        <div className="flex flex-wrap justify-between gap-x-6">
          <h2 className="text-xl text-green">
            <Link href={`/snacks/${item.productSlug}`} className="hover:underline">
              {item.name}
            </Link>
          </h2>
          <p className="text-lg font-semibold text-terracotta">{rupees(item.lineTotal)}</p>
        </div>
        <p className="text-muted">
          {item.pack}, {rupees(item.unitPrice)} each
        </p>
        {problem && <p className="mt-1 font-medium text-terracotta">{problem}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <Quantity label={`Packs of ${title}`} value={item.quantity} disabled={change.isPending || !isOpen || item.problem === "UNAVAILABLE"} onChange={set} />
          <button type="button" disabled={change.isPending} onClick={() => set(0)} className="min-h-12 font-semibold underline decoration-spice decoration-2 underline-offset-4 hover:decoration-current" aria-label={`Remove ${title}`}>
            Remove
          </button>
        </div>
        <ErrorNotice error={change.error} />
      </div>
    </li>
  );
}

type Delivery = NonNullable<Cart["delivery"]>;
export const isShort = (delivery: Cart["delivery"]): delivery is Delivery => delivery !== null && Number(delivery.shortBy) > 0;
export const minimumText = (delivery: Delivery) => `The minimum order for your area is ${rupees(delivery.minOrder!)}. Please add snacks for ${rupees(delivery.shortBy)} more.`;

/** Says what is wrong and what the customer can do about it here: orders are never sent elsewhere. */
export function deliveryText(delivery: Delivery): string {
  if (delivery.status === "DISTANCE_UNKNOWN" && delivery.isTemporary) return "We cannot work out the road distance right now, so we cannot take this order yet. Your cart is kept: please check again in a few minutes.";
  if (delivery.status === "DISTANCE_UNKNOWN") return `We do not know the road distance to ${delivery.pincode} yet, so we cannot deliver there. Please check the PIN code, or try another one.`;
  if (delivery.status === "OUT_OF_RANGE") return `We do not deliver that far yet: ${delivery.pincode} is ${delivery.distanceKm} km by road from our kitchen. Please try another PIN code.`;
  if (delivery.status !== "READY") return `We do not deliver snacks to ${delivery.pincode} yet. Please try another PIN code.`;
  return `${delivery.distanceKm} km by road from our kitchen.`;
}

function PincodeForm({ delivery }: { delivery: Cart["delivery"] }) {
  const change = useCartChange();
  const [pincode, setPincode] = useState(delivery?.pincode ?? "");
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate({ type: "pincode", pincode });
      }}
    >
      <div className="flex items-end gap-3">
        <TextField className="grow" label="Delivery PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} required value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))} />
        <Button type="submit" variant="secondary" busy={change.isPending} disabled={pincode.length !== 6}>
          Check
        </Button>
      </div>
      <p role="status" className={delivery && delivery.status !== "READY" ? "font-medium text-terracotta" : undefined}>{delivery ? deliveryText(delivery) : "See the delivery charge now, or continue and choose your address."}</p>
      <ErrorNotice error={change.error} />
    </form>
  );
}

export function OrderTotal({ subtotal, charge, total }: { subtotal: string; charge: string | null; total: string }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
      <dt>Snacks</dt>
      <dd className="text-right">{rupees(subtotal)}</dd>
      <dt>Delivery</dt>
      <dd className="text-right">{charge === null ? "Not known yet" : Number(charge) === 0 ? "Free" : rupees(charge)}</dd>
      <dt>Taxes</dt>
      <dd className="text-right">Included in the price</dd>
      <dt className="border-t border-line pt-3 text-xl font-semibold">{charge === null ? "Total without delivery" : "Total"}</dt>
      <dd className="border-t border-line pt-3 text-right text-xl font-semibold text-terracotta">{rupees(total)}</dd>
    </dl>
  );
}
