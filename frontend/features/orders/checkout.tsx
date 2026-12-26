"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, Checkbox, ErrorNotice, Loading, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useSession } from "@/features/auth/api";
import { CustomerSignIn } from "@/features/auth/customer-sign-in";
import { useCart, useCartChange, type Cart } from "@/features/cart/api";
import { OrderTotal } from "@/features/cart/cart-page";
import { usePaymentStatus } from "@/features/payments/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { contactFields, optionalText } from "@/lib/fields";
import { rupees } from "@/lib/format";
import { order } from "./api";

export function Checkout({ policy }: { policy: string | null }) {
  const cart = useCart();
  const session = useSession();
  const user = session.data?.user;
  const addresses = useAddresses(user?.role === "CUSTOMER");
  if (cart.isPending || session.isPending) return <Loading />;
  if (!cart.data || !session.data) return <ErrorNotice error={cart.error ?? session.error} />;
  if (cart.data.items.length === 0 || !cart.data.delivery || policy === null) {
    return (
      <div>
        <p className="mb-5 text-lg">{cart.data.items.length === 0 ? "Your cart is empty." : "Please check your cart first."}</p>
        <ButtonLink href={cart.data.items.length === 0 ? "/snacks" : "/cart"}>{cart.data.items.length === 0 ? "See our snacks" : "Go to your cart"}</ButtonLink>
      </div>
    );
  }
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.6fr_1fr]">
      <div className="lg:order-2">
        <Summary cart={cart.data} />
      </div>
      {!user && (
        <section>
          <h2 className="mb-3 text-2xl text-green">Sign in</h2>
          <p className="mb-5 text-lg">So that you can follow your order.</p>
          <CustomerSignIn next="/checkout" />
        </section>
      )}
      {user && user.role !== "CUSTOMER" && <p className="text-lg">You are signed in as staff. Sign in as a customer to order.</p>}
      {user?.role === "CUSTOMER" && (addresses.isPending ? <Loading /> : <CheckoutForm cart={cart.data} destination={cart.data.delivery} user={user} policy={policy} addresses={addresses.data ?? []} />)}
    </div>
  );
}

const Summary = ({ cart }: { cart: Cart }) => (
  <section aria-labelledby="order-summary" className="space-y-5 rounded-lg bg-sand p-6">
    <h2 id="order-summary" className="text-2xl text-green">
      Your order
    </h2>
    <ul className="space-y-2">
      {cart.items.map((item) => (
        <li key={item.variantId} className="flex justify-between gap-6">
          <span>
            {item.quantity} × {item.name}, {item.pack}
          </span>
          <span>{rupees(item.lineTotal)}</span>
        </li>
      ))}
    </ul>
    <OrderTotal subtotal={cart.subtotal} charge={cart.delivery?.charge ?? null} total={cart.total} />
    <TextLink href="/cart">Change your cart</TextLink>
  </section>
);

const schema = z.object({ ...contactFields, instructions: optionalText(500), acceptedPolicy: z.literal(true, "Please accept the cancellation policy.") });

interface CheckoutFormProps {
  cart: Cart;
  destination: NonNullable<Cart["delivery"]>;
  user: { name: string | null; phone: string | null; email: string | null };
  policy: string;
  addresses: Address[];
}

function CheckoutForm({ cart, destination, user, policy, addresses }: CheckoutFormProps) {
  const { pincode, placeId } = destination;
  const usual = addresses.find((a) => a.pincode === pincode); // The default comes first.
  const changeCart = useCartChange();
  const router = useRouter();
  const queryClient = useQueryClient();
  /** The same answers keep their key, so sending them twice cannot order twice. */
  const attempt = useRef({ body: "", key: "" });
  const placing = useMutation({
    mutationFn: ({ name, phone, email, addressLine, landmark, city, state, latitude, longitude, ...rest }: z.output<typeof schema> & { latitude?: number; longitude?: number }) => {
      const body = { contact: { name, phone, email }, address: { addressLine, landmark, city, state, pincode, placeId: placeId ?? undefined, latitude, longitude }, ...rest, expectedTotal: cart.total };
      const text = JSON.stringify(body);
      if (attempt.current.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      return request(order, "POST", "/orders", { ...body, idempotencyKey: attempt.current.key });
    },
    onSuccess: (placed) => {
      // The next order may have the same address and total.
      attempt.current = { body: "", key: "" };
      queryClient.setQueryData(["order", placed.orderNumber], placed);
      router.replace(`/my-orders/${placed.orderNumber}`);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ["cart"] }),
  });
  const { register, handleSubmit, formState, setValue } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: user.name ?? "", phone: localPhone(user.phone), email: user.email ?? "", addressLine: "", landmark: "", city: "", state: "", instructions: "", ...(usual && addressFields(usual)) },
  });
  const { errors } = formState;
  const fill = (values: Partial<ReturnType<typeof addressFields>>) => {
    for (const [field, value] of Object.entries(values)) setValue(field as keyof typeof values, value, { shouldValidate: formState.isSubmitted });
  };
  const empty = { addressLine: "", landmark: "", city: "", state: "" };
  // What can be sent and what it costs depend on where it goes, so the cart is worked out again.
  // The address follows only then: a street must never stand beside another place's PIN code.
  const moveTo = (to: { pincode: string; placeId?: string }, values: Parameters<typeof fill>[0]) => {
    if (to.pincode === pincode && (to.placeId ?? null) === placeId) return fill(values);
    fill(empty);
    changeCart.mutate({ type: "pincode", ...to }, { onSuccess: () => fill(values) });
  };
  const payment = usePaymentStatus();
  const [isVague, setIsVague] = useState(false);
  const saved = useState(usual?.id ?? "");
  const [, setSavedId] = saved;
  const place = useChosenPlace(usual, ({ addressLine, city, state, ...to }) => {
    setSavedId("");
    setIsVague(!to.pincode);
    if (to.pincode) moveTo({ pincode: to.pincode, placeId: to.placeId }, { addressLine, city: city ?? "", state: state ?? "" });
  });
  const choice = useAddressChoice(addresses, saved, (picked) => {
    setIsVague(false);
    place.set(picked);
    if (picked) moveTo({ pincode: picked.pincode, placeId: picked.placeId }, addressFields(picked));
    // Whatever is typed next is not the exact place chosen before.
    else moveTo({ pincode }, empty);
  });
  const usualPlace = usual?.placeId;
  const { mutate: moveCart } = changeCart;
  useEffect(() => {
    // The cart page asks only for a PIN code. The usual address there may be known more exactly.
    if (usualPlace) moveCart({ type: "pincode", pincode, placeId: usualPlace });
    // Once, for the address the form starts with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const submit = async (values: z.output<typeof schema>) => {
    const { name, phone, landmark, city, state } = values;
    const { addressLine, latitude, longitude } = place.complete({ addressLine: values.addressLine, pincode });
    if (await choice.keep({ name, phone, addressLine, landmark, city, state, pincode, placeId: placeId ?? undefined, latitude, longitude })) placing.mutate({ ...values, addressLine, latitude, longitude });
  };
  return (
    <form noValidate className="space-y-8" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this order." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField className="sm:col-span-2" label="Email (optional)" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        {place.search}
        {isVague && (
          <p role="alert" className="font-medium text-terracotta sm:col-span-2">
            We do not know the PIN code of that address. Please choose a more exact one, or type yours below.
          </p>
        )}
        <AddressField onChoose={place.choose} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
        <p className="sm:col-span-2">
          PIN code <strong className="font-semibold">{pincode}</strong>, from your cart. <TextLink href="/cart">Change it</TextLink>
        </p>
        <TextArea className="sm:col-span-2" label="Delivery instructions (optional)" rows={3} error={errors.instructions?.message} {...register("instructions")} />
        {choice.keeper}
      </fieldset>
      <section aria-labelledby="policy-title">
        <h2 id="policy-title" className="text-2xl text-green">Cancellation policy</h2>
        <p className="mt-2 whitespace-pre-line">{policy}</p>
        <Checkbox label="I accept the cancellation policy" error={errors.acceptedPolicy?.message} {...register("acceptedPolicy")} />
      </section>
      <p>
        {payment.data?.isAvailable
          ? `You pay on the next page. We keep your snacks for ${payment.data.holdMinutes} minutes until then.`
          : payment.isSuccess && "You pay nothing now. We will contact you about the payment."}
      </p>
      <ErrorNotice error={placing.error ?? changeCart.error} />
      {!cart.canCheckout && !placing.isPending && !placing.isSuccess && (
        <p role="alert" className="font-medium text-terracotta">
          Something in your cart needs your attention. <TextLink href="/cart">Review your cart</TextLink>
        </p>
      )}
      <Button type="submit" busy={placing.isPending || placing.isSuccess || choice.isPending || changeCart.isPending} disabled={!cart.canCheckout}>
        Place order for {rupees(cart.total)}
      </Button>
    </form>
  );
}
