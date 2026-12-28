"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { Button, Checkbox, ErrorNotice, Select } from "@/components/form";
import { hasFailed, LoadState } from "@/components/loading";
import { ReviewSkeleton } from "@/components/site-skeletons";
import { Amounts, Field } from "@/components/skeletons";
import { Steps } from "@/components/steps";
import { request, RequestError } from "@/lib/browser-api";
import { draftStore } from "@/lib/draft";
import { longDate, rupees } from "@/lib/format";
import type { Image as Photo } from "@/lib/image";
import { booking, customization, quote, SLOT_NAMES, slotText, type DeliverySlots, type Slot } from "./api";
import { EventForm, type CheckedEvent } from "./event-form";
import { forgetMenuWishes, keepMenuWishes, NO_OWN, OWN_MENU, toMenuRequest, useMenuWishes } from "./menu-wishes";
import { ChosenMenu, fitsMenu, MenuChoice } from "./menu-step";
import { PriceSummary } from "./price-summary";
import { ReviewStep } from "./review-step";

export interface BookableMenu {
  slug: string;
  name: string;
  description: string | null;
  image: Photo | null;
  /** null: the customer's own dishes, which staff price. */
  pricePerPerson: string | null;
  minGuests: number;
  maxGuests: number;
  /** When it can be booked for. */
  meals: Slot[];
  courses: { name: string; dishes: string[] }[];
}
export interface BookingRules {
  minGuests: number;
  maxGuests: number;
  breakfastNoticeHours: number;
  policy: string | null;
}

/** What the wizard knows, so that signing in, a reload or a look at another page loses nothing. */
const drafts = draftStore<{
  step: number;
  event: CheckedEvent;
  menuSlug: string | null;
  isPicking: boolean;
  swaps: Record<string, string>;
  addonIds: string[];
  attempt: { body: string; key: string };
}>("booking", 3);
const NEW_ATTEMPT = { body: "", key: "" };

/** The menu step says "Your menu" once one has been chosen. */
const STEPS = ["Event details", "Choose a menu", "Review and confirm"];
/** Refusals that another date, number of guests or address can solve. */
const EVENT_PROBLEMS = ["TOO_FEW_GUESTS", "TOO_MANY_GUESTS", "OUTSIDE_SERVICE_AREA", "DISTANCE_UNKNOWN"];

/** Whether any dish can be swapped or added for this many guests. */
const canChangeDishes = (options: z.output<typeof customization> | undefined, guests: number) =>
  !!options && [...options.swaps.flatMap((s) => s.options), ...options.addons].some((o) => guests >= o.minGuests);

export function BookingWizard({ menus, rules, deliverySlots, chargesDelivery, takesOnionPreference, takesMenuRequests, takesOwnMenus, today, initialMenu }: { menus: BookableMenu[]; rules: BookingRules; deliverySlots: DeliverySlots; chargesDelivery: boolean; takesOnionPreference: boolean; takesMenuRequests: boolean; takesOwnMenus: boolean; today: string; initialMenu: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isOffered = (slug: string | null) => menus.some((m) => m.slug === slug);
  const [draft] = useState(() => {
    const kept = drafts.read();
    if (!kept || (kept.menuSlug === initialMenu || !isOffered(initialMenu)) && isOffered(kept.menuSlug)) return kept;
    // They have since pressed "Book Now" on another menu, or theirs is no longer offered.
    return { ...kept, step: Math.min(kept.step, 1), menuSlug: isOffered(initialMenu) ? initialMenu : null, isPicking: !isOffered(initialMenu), swaps: {}, addonIds: [] };
  });
  const [step, setStep] = useState(draft?.step ?? 0);
  const [event, setEvent] = useState<CheckedEvent | null>(draft?.event ?? null);
  const [menuSlug, setMenuSlug] = useState(draft ? draft.menuSlug : (menus.find((m) => m.slug === initialMenu)?.slug ?? null));
  /** All menus are on offer. Not for those who chose theirs before coming here, until they ask to change it. */
  const [isPicking, setIsPicking] = useState(draft ? draft.isPicking : menuSlug === null);
  /** Dish name → chosen option id. */
  const [swaps, setSwaps] = useState<Record<string, string>>(draft?.swaps ?? {});
  const [addonIds, setAddonIds] = useState<string[]>(draft?.addonIds ?? []);

  const chooseMenu = (slug: string) => {
    setMenuSlug(slug);
    setSwaps({});
    setAddonIds([]);
  };
  // "Book Now" on another menu, while this page was kept alive behind the one with the menus.
  const [lastMenu, setLastMenu] = useState(initialMenu);
  /** A booking was made here, and the next one has not begun. */
  const [isAfresh, setIsAfresh] = useState(false);
  if (initialMenu !== lastMenu) {
    setLastMenu(initialMenu);
    if (isOffered(initialMenu) && initialMenu !== menuSlug) {
      chooseMenu(initialMenu!);
      setIsPicking(false);
      setStep(Math.min(step, 1));
    } else if (!isOffered(initialMenu) && isAfresh) {
      // The menu of the booking made before is not theirs for the next one.
      setMenuSlug(null);
      setIsPicking(true);
    }
  }

  const heading = useRef<HTMLHeadingElement>(null);
  const isFirstRender = useRef(true);
  useEffect(() => {
    // Takes keyboard and screen reader users to the new step.
    if (!isFirstRender.current) heading.current?.focus();
    isFirstRender.current = false;
  }, [step]);

  const guests = event?.payload.guestCount ?? 0;
  const menu = menus.find((m) => m.slug === menuSlug);
  const meal = event?.payload.slot;
  const menuFits = !!menu && fitsMenu(menu, guests) && !!meal && menu.meals.includes(meal);

  const isOwn = menuSlug === OWN_MENU;
  const { own = NO_OWN } = useMenuWishes(OWN_MENU);

  const customizing = {
    queryKey: ["customization", menuSlug],
    queryFn: () => request(customization, "GET", `/catering/menus/${encodeURIComponent(menuSlug!)}/customization`),
    staleTime: 60_000,
  };
  const options = useQuery({ ...customizing, enabled: !!menuSlug && !isOwn });
  // Choices made for more guests are dropped when the number falls below what they need.
  const offered = new Map([...(options.data?.swaps.flatMap((s) => s.options) ?? []), ...(options.data?.addons ?? [])].map((o) => [o.id, o.minGuests]));
  const canChange = canChangeDishes(options.data, guests);
  const usable = (ids: string[]) => ids.filter((id) => guests >= (offered.get(id) ?? Infinity)).sort();
  const choice = { ...(isOwn ? { ownMenu: { dishes: own.dishes.map((dish) => dish.name), others: own.others } } : { menuSlug }), guestCount: guests, swapOptionIds: usable(Object.values(swaps)), addonIds: usable(addonIds) };

  const venue = event?.payload.venue;
  // The same place as the booking will name, because the API prices the delivery again from that.
  const destination = chargesDelivery && venue ? { pincode: venue.pincode, placeId: venue.placeId, latitude: venue.latitude, longitude: venue.longitude } : {};
  const price = useQuery({
    queryKey: ["quote", choice, destination],
    queryFn: () => request(quote, "POST", "/bookings/quote", { ...choice, ...destination }),
    enabled: menuFits && (isOwn || options.isSuccess),
    // While dishes are changed, the last price stays until the next one is known. Never beside another address.
    placeholderData: (previous, query) => (JSON.stringify(query?.queryKey[2]) === JSON.stringify(destination) ? previous : undefined),
  });

  // A dish that was swapped at a set price is not there to be changed any more.
  const wishes = useMenuWishes(menuSlug);
  const swapped = price.data?.lines.map((line) => line.replacedName) ?? [];
  const menuRequest = takesMenuRequests ? toMenuRequest(wishes, (dish) => !swapped.includes(dish)) : null;

  /** The same answers keep the same key, so pressing the button twice cannot book twice. */
  const attempt = useRef(draft?.attempt ?? NEW_ATTEMPT);
  const keepDraft = useCallback(() => {
    if (event) drafts.save({ step, event, menuSlug, isPicking, swaps, addonIds, attempt: attempt.current });
    else drafts.forget();
    keepMenuWishes();
  }, [step, event, menuSlug, isPicking, swaps, addonIds]);
  useEffect(keepDraft, [keepDraft]);
  /** The button only turns busy on the next render, which a double click can beat. */
  const isSending = useRef(false);
  const submit = useMutation({
    mutationFn: () => {
      const body = { ...choice, ...event?.payload, ...(menuRequest && { menuRequest }), acceptedPolicy: true, expectedTotal: price.data?.totalAmount };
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
      forgetMenuWishes();
      setEvent(null);
      setSwaps({});
      setAddonIds([]);
      setStep(0);
      setMenuSlug(initialMenu);
      setIsPicking(initialMenu === null);
      setIsAfresh(true);
    };
  }, [isSuccess, reset, initialMenu]);
  const isEventProblem = submit.error instanceof RequestError && (submit.error.code.startsWith("SLOT_") || EVENT_PROBLEMS.includes(submit.error.code));
  const goTo = (next: number) => {
    submit.reset();
    isSending.current = false;
    setStep(next);
  };

  const changeMenu = () => {
    setIsPicking(true);
    goTo(1);
  };
  /** A menu chosen before is not asked for again. Its own step appears only if this many guests can change its dishes. */
  const afterEvent = async (checked: CheckedEvent) => {
    const { guestCount, slot } = checked.payload;
    const isChosen = !isPicking && !!menu && fitsMenu(menu, guestCount) && menu.meals.includes(slot);
    // If the dishes cannot be read now, the review says so.
    const dishes = isChosen && !isOwn ? await queryClient.ensureQueryData(customizing).catch(() => undefined) : undefined;
    setEvent(checked);
    setIsAfresh(false);
    if (!isChosen) setIsPicking(true);
    goTo(isChosen && !canChangeDishes(dishes, guestCount) ? 2 : 1);
  };

  const summary = event && (
    <p className="text-lg">
      {SLOT_NAMES[event.payload.slot]} on {longDate(event.payload.eventDate)} for {guests} guests, delivered {slotText(event.payload.deliverySlot)}
    </p>
  );

  const steps = STEPS.map((name, i) => ({ name: i === 1 && !isPicking ? "Your menu" : name, i })).filter(({ i }) => i !== 1 || isPicking || canChange || step === 1);

  return (
    <div>
      <Steps names={steps.map(({ name }) => name)} current={steps.findIndex(({ i }) => i === step)} />
      <h2 ref={heading} tabIndex={-1} className="mb-6 text-3xl text-green outline-none">{steps.find(({ i }) => i === step)?.name}</h2>

      {step === 0 && menuRequest && !isOwn && !isPicking && <p className="mb-6 border-l-4 border-green pl-4">Your requested menu changes are kept. You see them again before you confirm.</p>}
      {step === 0 && (
        <EventForm
takesOnionPreference={takesOnionPreference}
          rules={rules}
          today={today}
          deliverySlots={deliverySlots}
          menu={isPicking ? undefined : menu}
          event={event}
          onAvailable={afterEvent}
        />
      )}

      {step === 1 && (
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div className="min-w-0 space-y-8">
            {isPicking || !menuFits ? (
              <MenuChoice
                menus={menus.filter((m) => meal && m.meals.includes(meal))}
                guests={guests}
                chosen={menuSlug}
                canMakeOwn={takesOwnMenus}
                onChoose={(slug) => {
                  chooseMenu(slug);
                  // Loading the page again must not bring back the menu it was first opened with.
                  window.history.replaceState(null, "", `?${new URLSearchParams({ menu: slug })}`);
                }}
              />
            ) : (
              <ChosenMenu
                menu={menu}
                guests={guests}
                change={
                  <Button variant="secondary" onClick={() => setIsPicking(true)}>
                    Change menu
                  </Button>
                }
              />
            )}

            {menuSlug && !isOwn && (menuFits || options.error) && (
              <LoadState query={options} label="the choices for this menu">
                <Field />
              </LoadState>
            )}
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
            {menuFits ? price.data && <PriceSummary price={price.data} guestCount={guests} isPriceOpen={isOwn} /> : <p>Choose a menu to see the price.</p>}
            {menuFits && (
              <LoadState query={price} label="the price">
                <Amounts count={2} />
              </LoadState>
            )}
            <div className="flex flex-wrap gap-3">
              <Button disabled={!menuFits || !price.data || price.isFetching || price.isError}
                onClick={() => {
                  setIsPicking(false);
                  goTo(2);
                }}
              >
                Continue
              </Button>
              <Button variant="secondary" onClick={() => goTo(0)}>
                Back
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 2 && !price.data && (
        <LoadState query={[price, options].find(hasFailed) ?? (isOwn || options.data ? price : options)} label="your booking summary">
          <ReviewSkeleton />
        </LoadState>
      )}
      {step === 2 && !price.data && (hasFailed(price) || hasFailed(options)) && (
        <Button variant="secondary" onClick={changeMenu}>
          Change menu
        </Button>
      )}
      {step === 2 && event && menu && price.data && (
        <ReviewStep
          event={event}
          menu={menu}
          price={price.data}
          menuRequest={menuRequest}
          canAskForChanges={takesMenuRequests}
          policy={rules.policy}
          // Stays busy until the booking's own page has opened.
          busy={submit.isPending || submit.isSuccess || price.isFetching}
          onEditEvent={() => goTo(0)}
          onEditMenu={changeMenu}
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
