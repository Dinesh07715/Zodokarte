"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, Checkbox, ErrorNotice, TextArea, TextField } from "@/components/form";
import { hasFailed, LoadingArea, LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { CheckoutSkeleton } from "@/components/site-skeletons";
import { FieldsSkeleton } from "@/components/skeletons";
import { Steps } from "@/components/steps";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useNeedsPhone, useSession } from "@/features/auth/api";
import { CustomerSignIn } from "@/features/auth/customer-sign-in";
import { OtpForm } from "@/features/auth/otp-form";
import { useCart, useCartChange, type Cart } from "@/features/cart/api";
import { deliveryText, isShort, minimumText, OrderTotal } from "@/features/cart/cart-page";
import { usePaymentStatus } from "@/features/payments/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace, type Chosen } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { draftStore } from "@/lib/draft";
import { contactFields, optionalText, pincodeText } from "@/lib/fields";
import { rupees } from "@/lib/format";
import { order } from "./api";

export function Checkout({ policy }: { policy: string | null }) {
  const cart = useCart();
  const session = useSession();
  const user = session.data?.user;
  const customer = user?.role === "CUSTOMER" ? user : null;
  const addresses = useAddresses(!!customer);
  // Whoever begins as a visitor keeps the same form while signing in; nobody else waits for nothing.
  const [isBegun, setIsBegun] = useState(false);
  if (session.data && !user && !isBegun) setIsBegun(true);
  if (!cart.data || !session.data) {
    return (
      <LoadState query={[cart, session].find(hasFailed) ?? (cart.data ? session : cart)} label="the checkout">
        <CheckoutSkeleton />
      </LoadState>
    );
  }
  if (cart.data.items.length === 0 || policy === null) {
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
      {user && !customer ? (
        <p className="text-lg">You are signed in as staff. Sign in as a customer to order.</p>
      ) : customer && addresses.isPending && !hasFailed(addresses) && !isBegun ? (
        <LoadingArea label="your saved addresses">
          <FieldsSkeleton count={6} />
        </LoadingArea>
      ) : (
        <CheckoutForm cart={cart.data} user={customer} policy={policy} addresses={addresses.data ?? []} />
      )}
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
            <span className="block text-muted">{rupees(item.unitPrice)} each</span>
          </span>
          <span>{rupees(item.lineTotal)}</span>
        </li>
      ))}
    </ul>
    <OrderTotal subtotal={cart.subtotal} charge={cart.delivery?.charge ?? null} total={cart.total} />
    <TextLink href="/cart">Change your cart</TextLink>
  </section>
);

type Values = z.input<typeof schema>;
/** What has been filled in, while the customer signs in or looks at the cart again. `pincode`: where the cart was going. */
const drafts = draftStore<{ values: Values; pincode: string; place?: Chosen; isReviewing: boolean }>("checkout", 4);
/** A point as our API keeps it. */
const pointKey = (at?: { latitude?: number | null; longitude?: number | null } | null) => (at?.latitude != null && at.longitude != null ? `${at.latitude.toFixed(6)},${at.longitude.toFixed(6)}` : "");
const STEPS = ["Delivery details", "Review and place order"];

const schema = z.object({ ...contactFields, pincode: pincodeText, instructions: optionalText(500), acceptedPolicy: z.literal(true, "Please accept the cancellation policy.") });

type Destination = { pincode: string; placeId?: string; latitude?: number; longitude?: number };
interface CheckoutFormProps {
  cart: Cart;
  /** null: not signed in yet. */
  user: { name: string | null; phone: string | null; email: string | null } | null;
  policy: string;
  addresses: Address[];
}

function CheckoutForm({ cart, user, policy, addresses }: CheckoutFormProps) {
  /** Where the cart is going. It decides what may be sent and for how much. */
  const pincode = cart.delivery?.pincode ?? "";
  const placeId = cart.delivery?.placeId ?? null;
  const [draft] = useState(() => {
    const kept = drafts.read();
    // Another PIN code chosen in the cart since then means another address.
    return kept?.pincode === pincode ? kept : null;
  });
  // The default comes first. Without a PIN code in the cart yet, it also decides where to deliver.
  const usual = draft ? undefined : addresses.find((a) => (pincode ? a.pincode === pincode : a.isDefault));
  const needsPhone = useNeedsPhone(user);
  const [isReviewing, setIsReviewing] = useState(draft?.isReviewing ?? false);
  const heading = useRef<HTMLHeadingElement>(null);
  const changeCart = useCartChange();
  const router = useRouter();
  const queryClient = useQueryClient();
  /** The same answers keep their key, so sending them twice cannot order twice. */
  const attempt = useRef({ body: "", key: "" });
  const placing = useMutation({
    mutationFn: ({ name, phone, email, addressLine, landmark, city, state, pincode, latitude, longitude, ...rest }: z.output<typeof schema> & { latitude?: number; longitude?: number }) => {
      const body = { contact: { name, phone, email }, address: { addressLine, landmark, city, state, pincode, placeId: placeId ?? undefined, latitude, longitude }, ...rest, expectedTotal: cart.total };
      const text = JSON.stringify(body);
      if (attempt.current.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      return request(order, "POST", "/orders", { ...body, idempotencyKey: attempt.current.key });
    },
    onSuccess: (placed) => {
      drafts.forget();
      // The next order may have the same address and total.
      attempt.current = { body: "", key: "" };
      queryClient.setQueryData(["order", placed.orderNumber], placed);
      router.replace(`/my-orders/${placed.orderNumber}`);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ["cart"] }),
  });
  const { register, handleSubmit, formState, setValue, getValues, control } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: draft?.values ?? { name: user?.name ?? "", phone: localPhone(user?.phone ?? null), email: user?.email ?? "", addressLine: "", landmark: "", city: "", state: "", pincode: usual?.pincode ?? pincode, instructions: "", ...(usual && addressFields(usual)) },
  });
  const { errors } = formState;
  const typed = useWatch({ control }) as Values;
  const typedPincode = typed.pincode.trim();
  const fill = (values: Partial<ReturnType<typeof addressFields>> & { pincode?: string }) => {
    for (const [field, value] of Object.entries(values)) setValue(field as keyof typeof values, value, { shouldValidate: formState.isSubmitted });
  };
  const empty = { addressLine: "", landmark: "", city: "", state: "" };
  // What can be sent and what it costs depend on where it goes, so the cart is worked out again.
  // The address follows only then: a street must never stand beside another place's PIN code.
  const [unmoved, setUnmoved] = useState<{ to: Destination; values: Parameters<typeof fill>[0]; old: typeof empty } | null>(null);
  const moveTo = (to: Destination, values: Parameters<typeof fill>[0]) => {
    setUnmoved(null);
    if (to.pincode === pincode && (to.placeId ?? null) === placeId && pointKey(to) === pointKey(cart.delivery)) return fill({ ...values, pincode });
    const before = getValues();
    fill({ ...empty, pincode });
    changeCart.mutate(
      { type: "pincode", ...to },
      {
        onSuccess: () => fill({ ...values, pincode: to.pincode }),
        // Nothing the customer wrote may be lost. The move itself is tried again when they go on.
        onError: () => {
          const { addressLine, landmark, city, state } = before;
          const old = { addressLine, landmark, city, state };
          fill({ ...old, pincode });
          setUnmoved({ to, values, old });
        },
      },
    );
  };
  const payment = usePaymentStatus();
  const [isVague, setIsVague] = useState(false);
  const saved = useState(usual?.id ?? "");
  const [, setSavedId] = saved;
  const place = useChosenPlace(draft ? draft.place : usual, {
    pincode: typedPincode,
    getAddressLine: () => getValues("addressLine"),
    onChoose: ({ addressLine, city, state, latitude, longitude, ...to }) => {
      setSavedId("");
      setIsVague(!to.pincode);
      const values = { addressLine, city: city ?? "", state: state ?? "" };
      // The point says where it is, and without one it is only an area, which the PIN code says well enough.
      if (to.pincode) moveTo({ pincode: to.pincode, latitude, longitude }, values);
      // Never beside the PIN code of another place.
      else fill({ ...values, pincode: "" });
    },
  });
  const choice = useAddressChoice(addresses, saved, (picked) => {
    setIsVague(false);
    place.set(picked);
    if (picked) moveTo({ pincode: picked.pincode, placeId: picked.placeId }, addressFields(picked));
    // Whatever is typed next is not the exact place chosen before.
    else if (pincode) moveTo({ pincode }, empty);
    else fill(empty);
  });
  const usualPlace = usual?.placeId;
  const usualPincode = usual?.pincode;
  const { mutate: moveCart } = changeCart;
  useEffect(() => {
    // The cart page asks only for a PIN code. The usual address there may be known more exactly.
    if (usualPincode && (usualPlace || !pincode)) moveCart({ type: "pincode", pincode: usualPincode, placeId: usualPlace });
    // Once, for the address the form starts with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const at = place.destination({ addressLine: typed.addressLine, pincode });
  const isPriced = !at || pointKey(at) === pointKey(cart.delivery);
  const isWorking = changeCart.isPending || place.isPending;
  /** The point last sent. One that failed is sent again only when the customer goes on. */
  const sent = useRef<string>(undefined);
  const priceAgain = useEffectEvent(() => {
    sent.current = pointKey(at);
    moveCart({ type: "pincode", pincode, ...at });
  });
  const wanted = isPriced || isWorking || unmoved || !pincode || typedPincode !== pincode ? undefined : pointKey(at);
  useEffect(() => {
    // The pin was moved, or the address no longer belongs to it, so the road is another one.
    if (wanted !== undefined && wanted !== sent.current) priceAgain();
    if (isPriced) sent.current = undefined;
  }, [wanted, isPriced]);

  // Kept as it is typed, so that a look at the cart or a reload loses neither the address nor the pin.
  const { chosen } = place;
  const answers = JSON.stringify(typed);
  const untouched = useRef(answers);
  useEffect(() => {
    if (draft || answers !== untouched.current) drafts.save({ values: JSON.parse(answers) as Values, pincode, place: chosen, isReviewing });
  }, [draft, answers, pincode, chosen, isReviewing]);
  const goTo = (review: boolean) => {
    placing.reset();
    setIsReviewing(review);
    // Takes keyboard and screen reader users to the new step.
    requestAnimationFrame(() => heading.current?.focus());
  };
  const complete = (addressLine: string) => place.complete({ addressLine, pincode });
  const goOn = (priced: Cart) => {
    if (priced.canCheckout) goTo(true);
  };
  const moveAgain = ({ to, values, old }: NonNullable<typeof unmoved>) =>
    moveCart(
      { type: "pincode", ...to },
      {
        onSuccess: (priced) => {
          setUnmoved(null);
          // What they have corrected since then stays.
          const now = getValues();
          fill({ ...Object.fromEntries(Object.entries({ ...empty, ...values }).filter(([field]) => now[field as keyof typeof old] === old[field as keyof typeof old])), pincode: to.pincode });
          void handleSubmit(() => goOn(priced))();
        },
      },
    );
  const review = () => {
    if (unmoved) return moveAgain(unmoved);
    if (!isPriced) return moveCart({ type: "pincode", pincode, ...at }, { onSuccess: goOn });
    goOn(cart);
  };
  /** The button only turns busy on the next render, which a double click can beat. */
  const isSending = useRef(false);
  const submit = async (values: z.output<typeof schema>) => {
    if (isSending.current) return;
    isSending.current = true;
    const { name, phone, addressLine, landmark, city, state } = values;
    const { latitude, longitude } = complete(addressLine);
    const isKept = await choice.keep({ name, phone, addressLine, landmark, city, state, pincode, placeId: placeId ?? undefined, latitude, longitude });
    if (isKept) await placing.mutateAsync({ ...values, latitude, longitude }).catch(() => undefined); // Shown below.
    isSending.current = false;
  };
  const needsAttention = cart.delivery && !cart.canCheckout && !placing.isPending && !placing.isSuccess && (
    <p role="alert" className="font-medium text-terracotta">
      {!cart.isOpen
        ? "Online ordering is not open at the moment. Your cart is kept."
        : cart.delivery.status !== "READY"
          ? "Please change the delivery address to continue."
          : isShort(cart.delivery)
            ? minimumText(cart.delivery)
            : `${cart.items.filter((i) => i.problem).map((i) => i.name).join(", ")} cannot be ordered as it is now. Please change or remove it.`}{" "}
      <TextLink href="/cart">Change your cart</TextLink>
    </p>
  );
  const top = (
    <div>
      <Steps names={STEPS} current={isReviewing ? 1 : 0} />
      <h2 ref={heading} tabIndex={-1} className="text-3xl text-green outline-none">{STEPS[isReviewing ? 1 : 0]}</h2>
    </div>
  );
  if (isReviewing) {
    const { name, phone, email, addressLine, landmark, city, state, instructions } = getValues();
    const rows = [
      ["Deliver to", `${addressLine}${landmark ? `, near ${landmark}` : ""}, ${city}${state ? `, ${state}` : ""} ${pincode}`],
      ...(complete(addressLine).latitude !== undefined ? [["Map", "Your pin goes to the driver"]] : []),
      ["Contact", [name, phone, email].filter(Boolean).join(", ")],
      ...(instructions?.trim() ? [["Instructions", instructions]] : []),
    ];
    return (
      <div className="space-y-8">
        {top}
        <section aria-labelledby="delivery-title" className="space-y-5 rounded-lg border border-line bg-white p-6">
          <h3 id="delivery-title" className="text-2xl text-green">Delivery</h3>
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-6 gap-y-3">
            {rows.map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-muted">{term}</dt>
                <dd className="font-medium whitespace-pre-line [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
          {cart.delivery && <p>{deliveryText(cart.delivery)}</p>}
          <Button variant="secondary" disabled={placing.isPending || placing.isSuccess} onClick={() => goTo(false)}>
            Change delivery details
          </Button>
        </section>
        <section aria-labelledby="place-title" className="space-y-5">
          <h3 id="place-title" className="text-2xl text-green">{user ? (needsPhone ? "Verify your mobile number" : "Place your order") : "Sign in or create an account"}</h3>
          {!user ? (
            <>
              <p className="text-lg">Then you can place your order. Your cart, address and details are kept.</p>
              <CustomerSignIn next="/checkout" initialPhone={getValues("phone")} />
            </>
          ) : needsPhone ? (
            <>
              <p className="text-lg">We ask for this once, so that we can reach you about your orders.</p>
              <OtpForm connect initialPhone={getValues("phone")} />
            </>
          ) : (
            <>
              <p>
                {payment.data?.isAvailable
                  ? `You pay the full amount of ${rupees(cart.total)} on the next page. We keep your snacks for ${payment.data.holdMinutes} minutes until then.`
                  : payment.isSuccess && `You pay nothing now. We will contact you about paying ${rupees(cart.total)}.`}
              </p>
              {choice.keeper}
              <ErrorNotice error={placing.error ?? changeCart.error} />
              {needsAttention}
              <Button busy={placing.isPending || placing.isSuccess || choice.isPending || changeCart.isPending} disabled={!cart.canCheckout} onClick={(event) => void handleSubmit(submit, () => goTo(false))(event)}>
                Place order for {rupees(cart.total)}
              </Button>
            </>
          )}
        </section>
      </div>
    );
  }
  return (
    <form noValidate className="space-y-8" onSubmit={(event) => void handleSubmit(review)(event)}>
      {top}
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this order." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField className="sm:col-span-2" label="Email" hint="For the confirmation, updates and your invoice." type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        {isVague && (
          <p role="alert" className="font-medium text-terracotta sm:col-span-2">
            We do not know the PIN code of that address. Please choose a more exact one, or type yours below.
          </p>
        )}
        <AddressField {...place.field} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        {place.map}
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
        <TextField
          label="PIN code"
          inputMode="numeric"
          autoComplete="postal-code"
          error={errors.pincode?.message}
          {...register("pincode", {
            onChange: ({ target }: { target: HTMLInputElement }) => {
              const typed = target.value.trim();
              setIsVague(false);
              setUnmoved(null);
              if (!pincodeText.safeParse(typed).success || typed === pincode) return;
              changeCart.mutate({ type: "pincode", pincode: typed }, { onError: () => setValue("pincode", pincode) });
            },
          })}
        />
        <p role="status" className={`empty:hidden sm:col-span-2 ${cart.delivery && cart.delivery.status !== "READY" ? "font-medium text-terracotta" : ""}`}>
          {changeCart.isPending ? "Working out the delivery…" : cart.delivery && typedPincode === pincode && deliveryText(cart.delivery)}
        </p>
        <TextArea className="sm:col-span-2" label="Delivery instructions (optional)" rows={3} error={errors.instructions?.message} {...register("instructions")} />
      </fieldset>
      <section aria-labelledby="policy-title">
        <h2 id="policy-title" className="text-2xl text-green">Cancellation policy</h2>
        <p className="mt-2 whitespace-pre-line">{policy}</p>
        <Checkbox label="I accept the cancellation policy" error={errors.acceptedPolicy?.message} {...register("acceptedPolicy")} />
      </section>
      <ErrorNotice error={changeCart.error} />
      {needsAttention}
      <Button type="submit" busy={isWorking} disabled={!!cart.delivery && !cart.canCheckout}>
        Review your order
      </Button>
    </form>
  );
}
