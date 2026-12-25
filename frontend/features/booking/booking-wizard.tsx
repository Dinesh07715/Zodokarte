"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, ErrorNotice, Loading, Select } from "@/components/form";
import { request, RequestError } from "@/lib/browser-api";
import { longDate, rupees } from "@/lib/format";
import type { Image as Photo } from "@/lib/image";
import { booking, customization, quote, SLOT_NAMES, type Slot } from "./api";
import { forgetDraft, readDraft, saveDraft } from "./draft";
import { EventForm, type CheckedEvent } from "./event-form";
import { PriceSummary } from "./price-summary";
import { ReviewStep } from "./review-step";

export interface BookableMenu {
  slug: string;
  name: string;
  description: string | null;
  image: Photo | null;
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
  /** Delivery times of each meal, on the kitchen's clock. */
  windows: Record<Slot, { start: string; end: string } | null>;
}

const STEPS = ["Check availability", "Choose a menu", "Review and confirm"];
/** Refusals that another date, number of guests or address can solve. */
const EVENT_PROBLEMS = ["TOO_FEW_GUESTS", "TOO_MANY_GUESTS", "OUTSIDE_SERVICE_AREA", "DISTANCE_UNKNOWN"];

export function BookingWizard({ menus, rules, today, initialMenu }: { menus: BookableMenu[]; rules: BookingRules; today: string; initialMenu: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft] = useState(readDraft);
  useEffect(forgetDraft, []);
  const [step, setStep] = useState(draft && menus.some((m) => m.slug === draft.menuSlug) ? 2 : 0);
  const [event, setEvent] = useState<CheckedEvent | null>(draft?.event ?? null);
  const [menuSlug, setMenuSlug] = useState([draft?.menuSlug, initialMenu].find((slug) => menus.some((m) => m.slug === slug)) ?? null);
  /** Dish name → chosen option id. */
  const [swaps, setSwaps] = useState<Record<string, string>>(draft?.swaps ?? {});
  const [addonIds, setAddonIds] = useState<string[]>(draft?.addonIds ?? []);

  const heading = useRef<HTMLHeadingElement>(null);
  const isFirstRender = useRef(true);
  useEffect(() => {
    // Takes keyboard and screen reader users to the new step.
    if (!isFirstRender.current) heading.current?.focus();
    isFirstRender.current = false;
  }, [step]);

  const guests = event?.payload.guestCount ?? 0;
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
  /** The button only turns busy on the next render, which a double click can beat. */
  const isSending = useRef(false);
  const submit = useMutation({
    mutationFn: () => {
      const body = { ...choice, ...event?.payload, acceptedPolicy: true, expectedTotal: price.data?.totalAmount };
      const text = JSON.stringify(body);
      if (attempt.current.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      return request(booking, "POST", "/bookings", { ...body, idempotencyKey: attempt.current.key });
    },
    onSuccess: (created) => {
      forgetDraft();
      queryClient.setQueryData(["booking", created.bookingNumber], created);
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      router.push(`/my-bookings/${created.bookingNumber}`);
    },
    onError: () => {
      isSending.current = false;
      void queryClient.invalidateQueries({ queryKey: ["quote"] });
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  const { isSuccess, reset } = submit;
  useEffect(() => {
    if (!isSuccess) return;
    // Next.js keeps this page alive after leaving it, so the next booking must start afresh.
    return () => {
      reset();
      isSending.current = false;
      setEvent(null);
      setStep(0);
    };
  }, [isSuccess, reset]);
  const isEventProblem = submit.error instanceof RequestError && (submit.error.code.startsWith("SLOT_") || EVENT_PROBLEMS.includes(submit.error.code));
  const goTo = (next: number) => {
    submit.reset();
    isSending.current = false;
    setStep(next);
  };

  const summary = event && (
    <p className="text-lg">
      {SLOT_NAMES[event.payload.slot]} on {longDate(event.payload.eventDate)} for {guests} guests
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
        <EventForm
          rules={rules}
          today={today}
          event={event}
          onAvailable={(checked) => {
            setEvent(checked);
            goTo(1);
          }}
        />
      )}

      {step === 1 && (
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-8">
            <fieldset>
              <legend className="mb-3 text-lg">Your date is free. Menus for {guests} guests:</legend>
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
                      <span className="grow">
                        <span className="block text-lg font-semibold">
                          {m.name}, {rupees(m.pricePerPerson)} per person
                        </span>
                        {m.description && <span className="block">{m.description}</span>}
                        <span className="block text-muted">{m.dishes.join(", ")}</span>
                        <span className={`block ${fits ? "text-muted" : "font-medium"}`}>
                          For {m.minGuests} to {m.maxGuests} guests
                        </span>
                      </span>
                      {m.image && (
                        <span className="relative hidden aspect-[4/3] w-32 shrink-0 self-start overflow-hidden rounded-md bg-sand sm:block">
                          <Image src={m.image.url} alt={m.image.alt} fill sizes="128px" className="object-cover" />
                        </span>
                      )}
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

      {step === 2 && !price.data && !price.error && !options.error && <Loading />}
      {step === 2 && !price.data && (
        <ErrorNotice error={price.error ?? options.error}>
          <Button variant="secondary" className="mt-3" onClick={() => goTo(1)}>
            Change menu
          </Button>
        </ErrorNotice>
      )}
      {step === 2 && event && menu && price.data && (
        <ReviewStep
          event={event}
          menu={menu}
          price={price.data}
          policy={rules.policy}
          windows={rules.windows}
          // Stays busy until the booking's own page has opened.
          busy={submit.isPending || submit.isSuccess || price.isFetching}
          onLeave={() => saveDraft({ event, menuSlug: menu.slug, swaps, addonIds })}
          onEditEvent={() => goTo(0)}
          onEditMenu={() => goTo(1)}
          onConfirm={() => {
            if (isSending.current) return;
            isSending.current = true;
            submit.mutate();
          }}
        >
          <ErrorNotice error={submit.error ?? price.error}>
            {isEventProblem && (
              <Button variant="secondary" className="mt-3" onClick={() => goTo(0)}>
                Change date or details
              </Button>
            )}
          </ErrorNotice>
        </ReviewStep>
      )}
    </div>
  );
}
