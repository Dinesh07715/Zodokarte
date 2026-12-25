"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, ErrorNotice, Loading, Select, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { OtpForm } from "@/features/auth/otp-form";
import { usePaymentStatus } from "@/features/payments/api";
import { request, RequestError } from "@/lib/browser-api";
import { longDate, rupees } from "@/lib/format";
import { booking, customization, quote, SLOT_NAMES, SLOTS, type Slot } from "./api";
import { Calendar } from "./calendar";
import { DetailsForm, type DetailsPayload } from "./details-form";
import { PriceSummary } from "./price-summary";

export interface BookableMenu {
  slug: string;
  name: string;
  pricePerPerson: string;
  minGuests: number;
  maxGuests: number;
  dishes: string[];
}
export interface BookingRules {
  minGuests: number;
  maxGuests: number;
  noticeHours: number;
  policy: string | null;
}

const STEPS = ["Date and guests", "Menu", "Your details"];

export function BookingWizard({ menus, rules, today, initialMenu }: { menus: BookableMenu[]; rules: BookingRules; today: string; initialMenu: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();
  const [step, setStep] = useState(0);
  const [guestText, setGuestText] = useState("");
  const [slot, setSlot] = useState<Slot>("LUNCH");
  const [date, setDate] = useState<string | null>(null);
  const [menuSlug, setMenuSlug] = useState(menus.some((m) => m.slug === initialMenu) ? initialMenu : null);
  /** Dish name → chosen option id. */
  const [swaps, setSwaps] = useState<Record<string, string>>({});
  const [addonIds, setAddonIds] = useState<string[]>([]);

  const heading = useRef<HTMLHeadingElement>(null);
  const isFirstRender = useRef(true);
  useEffect(() => {
    // Takes keyboard and screen reader users to the new step.
    if (!isFirstRender.current) heading.current?.focus();
    isFirstRender.current = false;
  }, [step]);

  const guests = /^\d+$/.test(guestText) ? Number(guestText) : 0;
  const guestsAreValid = guests >= rules.minGuests && guests <= rules.maxGuests;
  const menu = menus.find((m) => m.slug === menuSlug);
  const menuFits = !!menu && guests >= menu.minGuests && guests <= menu.maxGuests;

  const options = useQuery({
    queryKey: ["customization", menuSlug],
    queryFn: () => request(customization, "GET", `/catering/menus/${encodeURIComponent(menuSlug!)}/customization`),
    enabled: !!menuSlug,
    staleTime: 60_000,
  });
  // Choices made for more guests are dropped when the number falls below what they need.
  const offered = new Map([...(options.data?.swaps.flatMap((s) => s.options) ?? []), ...(options.data?.addons ?? [])].map((o) => [o.id, o.minGuests]));
  const usable = (ids: string[]) => ids.filter((id) => guests >= (offered.get(id) ?? Infinity)).sort();
  const choice = { menuSlug, guestCount: guests, swapOptionIds: usable(Object.values(swaps)), addonIds: usable(addonIds) };

  const price = useQuery({
    queryKey: ["quote", choice],
    queryFn: () => request(quote, "POST", "/bookings/quote", choice),
    enabled: menuFits && options.isSuccess,
    placeholderData: (previous) => previous,
  });

  /** The same answers keep the same key, so pressing the button twice cannot book twice. */
  const attempt = useRef({ body: "", key: "" });
  const submit = useMutation({
    mutationFn: (details: DetailsPayload) => {
      const body = { ...choice, eventDate: date, slot, ...details, expectedTotal: price.data?.totalAmount };
      const text = JSON.stringify(body);
      if (attempt.current.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      return request(booking, "POST", "/bookings", { ...body, idempotencyKey: attempt.current.key });
    },
    onSuccess: (created) => {
      queryClient.setQueryData(["booking", created.bookingNumber], created);
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      router.push(`/my-bookings/${created.bookingNumber}`);
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ["quote"] });
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  const payment = usePaymentStatus();
  const slotWasRefused = submit.error instanceof RequestError && submit.error.code.startsWith("SLOT_");
  const goTo = (next: number) => {
    submit.reset();
    setStep(next);
  };

  const summary = date && (
    <p className="text-lg">
      {SLOT_NAMES[slot]} on {longDate(date)} for {guests} guests
    </p>
  );

  return (
    <div>
      <ol className="mb-8 flex flex-wrap gap-x-8 gap-y-2">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={`border-b-2 pb-1 ${i === step ? "border-terracotta font-semibold" : "border-transparent text-muted"}`}>
            {i + 1}. {name}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="mb-6 text-3xl text-green outline-none">{STEPS[step]}</h2>

      {step === 0 && (
        <div className="space-y-6">
          <div className="grid max-w-lg gap-5 sm:grid-cols-2">
            <TextField
              label="Number of guests"
              inputMode="numeric"
              value={guestText}
              onChange={(e) => {
                setGuestText(e.target.value.trim());
                setDate(null);
              }}
              hint={`${rules.minGuests} to ${rules.maxGuests}`}
              error={guestText && !guestsAreValid ? `Enter a number from ${rules.minGuests} to ${rules.maxGuests}.` : undefined}
            />
            <Select
              label="Meal"
              value={slot}
              onChange={(e) => {
                setSlot(e.target.value as Slot);
                setDate(null);
              }}
            >
              {SLOTS.map((s) => (
                <option key={s} value={s}>
                  {SLOT_NAMES[s]}
                </option>
              ))}
            </Select>
          </div>
          {guestsAreValid ? (
            <Calendar today={today} guests={guests} slot={slot} value={date} onChange={setDate} />
          ) : (
            <p className="text-lg text-muted">Enter the number of guests to see free dates.</p>
          )}
          <div aria-live="polite">{summary}</div>
          <Button disabled={!guestsAreValid || !date} onClick={() => goTo(1)}>
            Choose a menu
          </Button>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-8">
            <fieldset>
              <legend className="mb-3 text-lg">Menus for {guests} guests</legend>
              <div className="grid gap-3">
                {menus.map((m) => {
                  const fits = guests >= m.minGuests && guests <= m.maxGuests;
                  return (
                    <label key={m.slug} className="flex gap-3 rounded-lg border border-line bg-white p-4 has-checked:border-green has-checked:ring-1 has-checked:ring-green">
                      <input
                        type="radio"
                        name="menu"
                        checked={menuSlug === m.slug}
                        disabled={!fits}
                        onChange={() => {
                          setMenuSlug(m.slug);
                          setSwaps({});
                          setAddonIds([]);
                        }}
                        className="mt-1.5 size-5 shrink-0 accent-green"
                      />
                      <span>
                        <span className="block text-lg font-semibold">
                          {m.name}, {rupees(m.pricePerPerson)} per person
                        </span>
                        <span className="block text-muted">{fits ? m.dishes.join(", ") : `For ${m.minGuests} to ${m.maxGuests} guests`}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {menuFits && options.isPending && <Loading />}
            <ErrorNotice error={options.error} />
            {menuFits && options.data && (options.data.swaps.length > 0 || options.data.addons.length > 0) && (
              <fieldset className="space-y-5">
                <legend className="mb-3 font-display text-2xl text-green">Make it yours</legend>
                {options.data.swaps.map((dish) => (
                  <Select key={dish.name} label={`${dish.course}: ${dish.name}`} value={swaps[dish.name] ?? ""} onChange={(e) => setSwaps({ ...swaps, [dish.name]: e.target.value })}>
                    <option value="">Keep {dish.name}</option>
                    {dish.options.map((o) => (
                      <option key={o.id} value={o.id} disabled={guests < o.minGuests}>
                        {o.name} ({Number(o.extraPerPerson) > 0 ? `+${rupees(o.extraPerPerson)} per person` : "no extra charge"}){guests < o.minGuests ? `, from ${o.minGuests} guests` : ""}
                      </option>
                    ))}
                  </Select>
                ))}
                {options.data.addons.map((addon) => (
                  <Checkbox
                    key={addon.id}
                    disabled={guests < addon.minGuests}
                    checked={choice.addonIds.includes(addon.id)}
                    onChange={(e) => setAddonIds(e.target.checked ? [...addonIds, addon.id] : addonIds.filter((id) => id !== addon.id))}
                    label={
                      <>
                        <span className="font-medium">Add {addon.name}</span>, {rupees(addon.price)}
                        {addon.chargeType === "PER_PERSON" && " per person"}
                        {guests < addon.minGuests && `, from ${addon.minGuests} guests`}
                        {addon.description && <span className="block text-muted">{addon.description}</span>}
                      </>
                    }
                  />
                ))}
              </fieldset>
            )}
          </div>
          <div className="space-y-5 self-start rounded-lg bg-sand p-6 lg:sticky lg:top-24">
            {summary}
            {menuFits ? price.data && <PriceSummary price={price.data} guestCount={guests} /> : <p>Choose a menu to see the price.</p>}
            <ErrorNotice error={price.error} />
            <div className="flex flex-wrap gap-3">
              <Button disabled={!menuFits || !price.data || price.isFetching || price.isError} onClick={() => goTo(2)}>
                Continue
              </Button>
              <Button variant="secondary" onClick={() => goTo(0)}>
                Back
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 2 && menu && price.data && (
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div className="order-2 space-y-6 lg:order-1">
            {session.isPending && <Loading />}
            <ErrorNotice error={session.error} />
            {session.data &&
              (session.data.user === null ? (
                <>
                  <p className="text-lg">Sign in with your mobile number to send the request and follow its progress.</p>
                  <OtpForm />
                </>
              ) : session.data.user.role !== "CUSTOMER" ? (
                <p className="text-lg">You are signed in as staff. Sign out of the admin area to book as a customer.</p>
              ) : rules.policy ? (
                <DetailsForm user={session.data.user} policy={rules.policy} busy={submit.isPending} onSubmit={(details) => submit.mutate(details)} />
              ) : (
                <p className="text-lg">The cancellation policy is being updated. Please reload this page in a minute.</p>
              ))}
            <ErrorNotice error={submit.error}>
              {slotWasRefused && (
                <Button variant="secondary" className="mt-3" onClick={() => { setDate(null); goTo(0); }}>
                  Choose another date
                </Button>
              )}
            </ErrorNotice>
          </div>
          <aside aria-label="Your booking" className="order-1 space-y-4 self-start rounded-lg bg-sand p-6 lg:sticky lg:top-24 lg:order-2">
            <p className="font-display text-2xl text-green">{menu.name}</p>
            {summary}
            <PriceSummary price={price.data} guestCount={guests} />
            <p>
              {payment.data?.isAvailable && !payment.data.reviewBookingsFirst
                ? `You pay the advance on the next page. We hold your date for ${payment.data.holdMinutes} minutes until then.`
                : payment.data?.isAvailable
                  ? "Nothing is paid now. Once we have checked your request, you can pay the advance here."
                  : payment.isSuccess && "Nothing is paid now. We check your request and contact you about the advance."}
            </p>
            <Button variant="secondary" onClick={() => goTo(1)}>
              Back
            </Button>
          </aside>
        </div>
      )}
    </div>
  );
}
