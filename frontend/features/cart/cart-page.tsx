"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, Loading, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { rupees, whatsappLink } from "@/lib/format";
import { useCart, useCartChange, type Cart, type CartItem } from "./api";
import { Quantity } from "./quantity";

export function CartPage({ whatsapp }: { whatsapp: string | null }) {
  const cart = useCart();
  if (cart.isPending) return <Loading />;
  if (!cart.data) return <ErrorNotice error={cart.error} />;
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
  const message = ["Hi! I would like to order:", ...items.map((i) => `${i.quantity} × ${i.name}, ${i.pack}`), `PIN code: ${delivery?.pincode ?? ""}`].join("\n");
  const needsHelp = !isOpen || (delivery && delivery.status !== "READY");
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
        {delivery && Number(delivery.shortBy) > 0 && (
          <p className="font-medium text-terracotta">
            The minimum order for your area is {rupees(delivery.minOrder!)}. Please add snacks for {rupees(delivery.shortBy)} more.
          </p>
        )}
        {items.some((i) => i.problem) && <p className="font-medium text-terracotta">Please change the items marked in your cart to continue.</p>}
        {!isOpen && <p>Online ordering is not open at the moment.</p>}
        {canContinue && (
          <ButtonLink href="/checkout" className="w-full">
            Continue to checkout
          </ButtonLink>
        )}
        {needsHelp && (whatsapp ? <ButtonLink href={whatsappLink(whatsapp, message)}>Ask us on WhatsApp</ButtonLink> : <TextLink href="/contact">See how to contact us</TextLink>)}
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

export function deliveryText(delivery: NonNullable<Cart["delivery"]>): string {
  if (delivery.status === "DISTANCE_UNKNOWN" && delivery.isTemporary) return "We cannot work out the road distance right now, so we cannot take this order online yet. Please try again in a few minutes, or ask us.";
  if (delivery.status === "DISTANCE_UNKNOWN") return `We do not know the road distance to ${delivery.pincode} yet, so we cannot take this order online. Please check the PIN code, or ask us.`;
  if (delivery.status === "OUT_OF_RANGE") return `We do not deliver online that far yet: it is ${delivery.distanceKm} km by road from our kitchen. Please ask us.`;
  if (delivery.status !== "READY") return `Online delivery to ${delivery.pincode} is not available yet. Please ask us.`;
  return `${delivery.distanceKm} km by road from our kitchen.${delivery.freeAbove ? ` Delivery is free from ${rupees(delivery.freeAbove)}.` : ""}`;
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
      <p role="status">{delivery ? deliveryText(delivery) : "See the delivery charge now, or continue and choose your address."}</p>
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
      <dt className="border-t border-line pt-3 text-xl font-semibold">Total</dt>
      <dd className="border-t border-line pt-3 text-right text-xl font-semibold text-terracotta">{rupees(total)}</dd>
    </dl>
  );
}
