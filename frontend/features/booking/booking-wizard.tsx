"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Checkbox, ErrorNotice, Loading, Select } from "@/components/form";
import { request, RequestError } from "@/lib/browser-api";
import { draftStore } from "@/lib/draft";
import { longDate, rupees } from "@/lib/format";
import type { Image as Photo } from "@/lib/image";
import { booking, customization, quote, SLOT_NAMES, type Slot } from "./api";
import { EventForm, type CheckedEvent } from "./event-form";
import { fitsMenu, MenuChoice } from "./menu-step";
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
  courses: { name: string; dishes: string[] }[];
}
export interface BookingRules {
  minGuests: number;
  maxGuests: number;
  noticeHours: number;
  policy: string | null;
  /** Delivery times of each meal, on the kitchen's clock. */
  windows: Record<Slot, { start: string; end: string } | null>;
}

/** What the wizard knows, so that signing in, a reload or a look at another page loses nothing. */
const drafts = draftStore<{
  step: number;
  event: CheckedEvent;
  menuSlug: string | null;
  swaps: Record<string, string>;
  addonIds: string[];
  attempt: { body: string; key: string };
}>("booking", 1);
const NEW_ATTEMPT = { body: "", key: "" };

const STEPS = ["Event details", "Choose a menu", "Review and confirm"];
/** Refusals that another date, number of guests or address can solve. */
const EVENT_PROBLEMS = ["TOO_FEW_GUESTS", "TOO_MANY_GUESTS", "OUTSIDE_SERVICE_AREA", "DISTANCE_UNKNOWN"];

export function BookingWizard({ menus, rules, today, initialMenu }: { menus: BookableMenu[]; rules: BookingRules; today: string; initialMenu: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft] = useState(() => {
    const kept = drafts.read();
    const isOffered = (slug: string | null) => menus.some((m) => m.slug === slug);
    if (!kept || (kept.menuSlug === initialMenu || !isOffered(initialMenu)) && isOffered(kept.menuSlug)) return kept;
    // They have since pressed "Book Now" on another menu, or theirs is no longer offered.
    return { ...kept, step: Math.min(kept.step, 1), menuSlug: isOffered(initialMenu) ? initialMenu : null, swaps: {}, addonIds: [] };
  });
  const [step, setStep] = useState(draft?.step ?? 0);
  const [event, setEvent] = useState<CheckedEvent | null>(draft?.event ?? null);
  const [menuSlug, setMenuSlug] = useState(draft ? draft.menuSlug : (menus.find((m) => m.slug === initialMenu)?.slug ?? null));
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
  const menuFits = !!menu && fitsMenu(menu, guests);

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
  const attempt = useRef(draft?.attempt ?? NEW_ATTEMPT);
  const keepDraft = useCallback(() => {
    if (event) drafts.save({ step, event, menuSlug, swaps, addonIds, attempt: attempt.current });
    else drafts.forget();
  }, [step, event, menuSlug, swaps, addonIds]);
  useEffect(keepDraft, [keepDraft]);
  /** The button only turns busy on the next render, which a double click can beat. */
  const isSending = useRef(false);
  const submit = useMutation({
    mutationFn: () => {
      const body = { ...choice, ...event?.payload, acceptedPolicy: true, expectedTotal: price.data?.totalAmount };
      const text = JSON.stringify(body);
      if (attempt.current.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      // Also if the answer gets lost and the page is loaded again.
      keepDraft();
      return request(booking, "POST", "/bookings", { ...body, idempotencyKey: attempt.current.key });
    },
    onSuccess: (created) => {
      drafts.forget();
      attempt.current = NEW_ATTEMPT;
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
          <div className="min-w-0 space-y-8">
            <MenuChoice
              menus={menus}
              guests={guests}
              chosen={menuSlug}
              onChoose={(slug) => {
                setMenuSlug(slug);
                setSwaps({});
                setAddonIds([]);
              }}
            />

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
            {menuFits && <p className="text-xl text-green">{menu.name}</p>}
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
          // Stays busy until the booking's own page has opened.
          busy={submit.isPending || submit.isSuccess || price.isFetching}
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
