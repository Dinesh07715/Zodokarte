"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { hasFailed, LoadingArea } from "@/components/loading";
import { TextLink } from "@/components/section";
import { EventFormSkeleton } from "@/components/site-skeletons";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useSession } from "@/features/auth/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace, type Chosen } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { contactFields, optionalText, pincodeText } from "@/lib/fields";
import { draftStore } from "@/lib/draft";
import { longDate } from "@/lib/format";
import { eventCheck, ONION_NAMES, ONION_PREFERENCES, reach, SLOT_NAMES, SLOTS, slotText, type DeliverySlots } from "./api";
import type { BookableMenu, BookingRules } from "./booking-wizard";
import { Calendar } from "./calendar";
import { ChosenMenu } from "./menu-step";

const eventSchema = ({ minGuests, maxGuests }: Limits, deliverySlots: DeliverySlots) => {
  const guestText = `Enter a number from ${minGuests} to ${maxGuests}.`;
  return z
    .object({
      ...contactFields,
      guests: z.string().trim().regex(/^\d+$/, guestText).transform(Number).pipe(z.number().min(minGuests, guestText).max(maxGuests, guestText)),
      slot: z.enum(SLOTS),
      date: z.string().min(1, "Choose a date."),
      deliverySlot: z.string().nullable(),
      pincode: pincodeText,
      lessSpice: z.boolean(),
      jainFood: z.boolean(),
      onionPreference: z.enum(ONION_PREFERENCES).nullish(),
      instructions: optionalText(1000),
    })
    .check(
      // Also while other fields are still empty. A slot kept from another meal, or no longer offered, does not count.
      z.superRefine((values, context) => {
        if (!values.deliverySlot || !deliverySlots[values.slot]?.includes(values.deliverySlot)) context.addIssue({ code: "custom", path: ["deliverySlot"], message: "Choose a delivery slot." });
      }),
    );
};
interface Limits {
  minGuests: number;
  maxGuests: number;
}
type Schema = ReturnType<typeof eventSchema>;
type Input = z.input<Schema>;
const drafts = draftStore<{ typed: Input; place?: Chosen }>("event", 3);

/** The API's shape of the same answers. */
const toPayload = (v: z.output<Schema>) => ({
  eventDate: v.date,
  slot: v.slot,
  deliverySlot: v.deliverySlot!, // The schema refuses a form without one.
  guestCount: v.guests,
  contact: { name: v.name, phone: v.phone, email: v.email },
  venue: { addressLine: v.addressLine, landmark: v.landmark, city: v.city, state: v.state, pincode: v.pincode },
  needs: {
    lessSpice: v.lessSpice,
    jainFood: v.jainFood,
    onionPreference: v.onionPreference ?? undefined,
    instructions: v.instructions,
  },
});
type Payload = ReturnType<typeof toPayload>;

/** An event the API has said yes to. */
export interface CheckedEvent {
  /** As typed, to fill the form again when the customer comes back to it. */
  typed: Input;
  payload: Payload & { venue: Payload["venue"] & { placeId?: string; latitude?: number; longitude?: number } };
  isDeliveryChecked: boolean;
  /** The pin, to put it back on the map. */
  place?: Chosen;
}

interface EventFormProps {
  rules: BookingRules;
  deliverySlots: DeliverySlots;
  takesOnionPreference: boolean;
  /** Chosen before coming here, so it is not asked for again. */
  menu: BookableMenu | undefined;
  today: string;
  event: CheckedEvent | null;
  onAvailable: (event: CheckedEvent) => void | Promise<void>;
}

/** What we must know before a menu makes sense. The API decides whether the event can be booked. */
export function EventForm(props: EventFormProps) {
  const session = useSession();
  const user = session.data?.user?.role === "CUSTOMER" ? session.data.user : null;
  const addresses = useAddresses(!!user);
  // Visitors who are not signed in type everything, as does anyone whose addresses cannot be read.
  const isWaiting = [session, ...(user ? [addresses] : [])].some((query) => query.isPending && !hasFailed(query));
  if (isWaiting) {
    return (
      <LoadingArea label="the booking form">
        <EventFormSkeleton />
      </LoadingArea>
    );
  }
  return <Fields {...props} user={user} addresses={addresses.data ?? []} />;
}

function Fields({ rules, deliverySlots, takesOnionPreference, menu, today, event, onAvailable, user, addresses }: EventFormProps & { user: { name: string | null; phone: string | null; email: string | null } | null; addresses: Address[] }) {
  const queryClient = useQueryClient();
  const offered = SLOTS.filter((s) => deliverySlots[s].length > 0 && (!menu || menu.meals.includes(s)));
  const hours = rules.breakfastNoticeHours;
  const { minGuests, maxGuests } = menu ?? rules;
  const [draft] = useState(drafts.read);
  const usual = draft || event ? undefined : addresses.find((a) => a.isDefault);
  const { register, handleSubmit, formState, setValue, getValues, control } = useForm<Input, unknown, z.output<Schema>>({
    resolver: zodResolver(eventSchema({ minGuests, maxGuests }, deliverySlots)) as never,
    defaultValues: draft?.typed ?? event?.typed ?? {
      guests: "",
      slot: offered.includes("LUNCH") ? "LUNCH" : (offered[0] ?? "LUNCH"),
      date: "",
      deliverySlot: null,
      name: user?.name ?? "",
      phone: localPhone(user?.phone ?? null),
      email: user?.email ?? "",
      addressLine: "",
      landmark: "",
      city: "Hyderabad",
      state: "",
      pincode: "",
      lessSpice: false,
      jainFood: false,
      onionPreference: null,
      instructions: "",
      ...(usual && { ...addressFields(usual), pincode: usual.pincode }),
    },
  });
  const { errors, isSubmitted } = formState;
  const [guestText, slot, date, pincode, addressLine, onions] = useWatch({ control, name: ["guests", "slot", "date", "pincode", "addressLine", "onionPreference"] });
  // The menu may have been changed since to one for other meals.
  const isServed = offered.includes(slot);
  useEffect(() => {
    if (isServed || !offered[0]) return;
    setValue("slot", offered[0]);
    setValue("date", "");
    setValue("deliverySlot", null);
  });
  const guests = /^\d+$/.test(guestText.trim()) ? Number(guestText) : 0;
  const guestsAreValid = guests >= minGuests && guests <= maxGuests;

  const saved = useState(usual?.id ?? "");
  const [, setSavedId] = saved;
  const place = useChosenPlace(draft ? draft.place : (usual ?? event?.place ?? event?.payload.venue), {
    pincode: pincode.trim(),
    getAddressLine: () => getValues("addressLine"),
    onChoose: ({ addressLine, city, state, pincode }) => {
      setSavedId("");
      check.reset();
      for (const [field, value] of Object.entries({ addressLine, city: city ?? "", state: state ?? "", pincode: pincode ?? "" })) {
        setValue(field as "addressLine", value, { shouldValidate: isSubmitted });
      }
    },
  });
  // Kept as it is typed, so that a reload before the check loses nothing either.
  const typed = JSON.stringify(useWatch({ control }));
  const { chosen } = place;
  const untouched = useRef(typed);
  useEffect(() => {
    if (typed !== untouched.current) drafts.save({ typed: JSON.parse(typed) as Input, place: chosen });
  }, [typed, chosen]);
  const choice = useAddressChoice(addresses, saved, (picked) => {
    const values = picked ? { ...addressFields(picked), pincode: picked.pincode } : { addressLine: "", landmark: "", state: "", pincode: "" };
    place.set(picked);
    for (const [field, value] of Object.entries(values)) setValue(field as keyof typeof values, value, { shouldValidate: isSubmitted });
  });

  const check = useMutation({
    mutationFn: ({ payload: { eventDate, slot, deliverySlot, guestCount, venue } }: Omit<CheckedEvent, "isDeliveryChecked">) =>
      request(eventCheck, "POST", "/bookings/check", { eventDate, slot, deliverySlot, guestCount, pincode: venue.pincode, placeId: venue.placeId, ...place.destination(venue) }),
    onSuccess: ({ isDeliveryChecked }, checked) => {
      drafts.forget();
      return onAvailable({ ...checked, isDeliveryChecked });
    },
    // The calendar was drawn earlier; the date may have been taken since.
    onError: () => void queryClient.invalidateQueries({ queryKey: ["availability"] }),
  });
  const submit = async (values: z.output<Schema>) => {
    const payload = { ...toPayload(values), venue: place.complete(toPayload(values).venue) };
    const { name, phone } = values;
    if (!(await choice.keep({ name, phone, ...payload.venue }))) return;
    check.mutate({ payload, typed: { ...values, guests: String(values.guests), addressLine: payload.venue.addressLine }, place: place.chosen });
  };

  return (
    <form noValidate className="space-y-10" onChange={() => check.isError && check.reset()} onSubmit={(event) => void handleSubmit(submit)(event)}>
      {menu && <ChosenMenu menu={menu} guests={guestsAreValid ? guests : null} change={<TextLink href="/catering">Change menu</TextLink>} />}
      <fieldset className="space-y-6">
        <legend className="mb-3 font-display text-2xl text-green">Your event</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Number of guests"
            inputMode="numeric"
            hint={`${minGuests} to ${maxGuests}${menu ? " for this menu" : ""}`}
            error={guestText && !guestsAreValid ? `Enter a number from ${minGuests} to ${maxGuests}.` : errors.guests?.message}
            {...register("guests", { onChange: () => setValue("date", "") })}
          />
          <Select
            label="Meal"
            {...register("slot", {
              onChange: () => {
                setValue("date", "");
                // The other meal is delivered at other times.
                setValue("deliverySlot", null);
              },
            })}
          >
            {offered.map((s) => (
              <option key={s} value={s}>
                {SLOT_NAMES[s]}
              </option>
            ))}
          </Select>
        </div>
        {slot === "BREAKFAST" && <p>Please book breakfast at least {hours} hours ahead.</p>}
        {offered.length === 0 && <p className="font-medium text-terracotta">This menu cannot be booked online at the moment. Please choose another, or contact us.</p>}
        {guestsAreValid ? (
          <Calendar
            today={today}
            guests={guests}
            slot={slot}
            value={date || null}
            onChange={(day) => {
              check.reset();
              setValue("date", day, { shouldValidate: true });
            }}
          />
        ) : (
          <p className="text-lg text-muted">Enter the number of guests to see free dates.</p>
        )}
        <div aria-live="polite">
          {date ? (
            <p className="text-lg">
              {SLOT_NAMES[slot]} on {longDate(date)} for {guests} guests
            </p>
          ) : (
            errors.date && <p className="font-medium text-terracotta">{errors.date.message}</p>
          )}
        </div>
      </fieldset>
      <fieldset aria-describedby="delivery-slot-about">
        <legend className="mb-1 font-display text-2xl text-green">Delivery slot</legend>
        <p id="delivery-slot-about" className="mb-3 text-muted">When we bring the food for your {SLOT_NAMES[slot].toLowerCase()}.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {deliverySlots[slot].map((time) => (
            <label key={time} className="flex min-h-14 items-center gap-3 rounded-md border border-muted bg-white px-4 py-2 has-checked:border-green has-checked:outline-1 has-checked:outline-green">
              <input type="radio" value={time} aria-describedby={errors.deliverySlot && "delivery-slot-error"} className="size-5 shrink-0 accent-green" {...register("deliverySlot")} />
              {slotText(time)}
            </label>
          ))}
        </div>
        {errors.deliverySlot && <p id="delivery-slot-error" className="mt-1 font-medium text-terracotta">{errors.deliverySlot.message}</p>}
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        <AddressField {...place.field} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        {place.map}
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
        <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" error={errors.pincode?.message} {...register("pincode")} />
        <Reach pincode={pincode.trim()} point={place.destination({ addressLine, pincode: pincode.trim() })} isWaiting={place.isPending} />
        {user && choice.keeper}
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact person</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this booking." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Email" hint="For the confirmation, updates and your invoice." type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-display text-2xl text-green">Food needs</legend>
        <Checkbox label="Less spice" {...register("lessSpice")} />
        <Checkbox label="Jain food" {...register("jainFood")} />
        {takesOnionPreference && (
          <div role="group" aria-labelledby="onion-title" className="mt-3 mb-5">
            <p id="onion-title" className="mb-2 font-medium">Onion preference</p>
            <div className="grid max-w-md grid-cols-2 gap-3">
              {ONION_PREFERENCES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={onions === option}
                  // Pressing the chosen one again takes it back: nobody has to choose.
                  onClick={() => setValue("onionPreference", onions === option ? null : option)}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-green bg-white px-2 py-2 font-semibold text-green hover:bg-sand aria-pressed:bg-green aria-pressed:text-white"
                >
                  {onions === option && <Check aria-hidden size={18} className="shrink-0" />}
                  {ONION_NAMES[option]}
                </button>
              ))}
            </div>
          </div>
        )}
        <TextArea className="mt-3" label="Special instructions (optional)" error={errors.instructions?.message} {...register("instructions")} />
      </fieldset>
      <ErrorNotice error={check.error}>
        <p className="mt-1 font-normal">Change the date or the details above, and try again.</p>
      </ErrorNotice>
      <Button type="submit" busy={check.isPending || choice.isPending || place.isPending}>
        Continue
      </Button>
    </form>
  );
}

/** Whether we cater there, as soon as the PIN code is known, and again for each exact point. Finding an address says nothing about that. */
function Reach({ pincode, point, isWaiting }: { pincode: string; point: { latitude?: number; longitude?: number } | undefined; isWaiting: boolean }) {
  const query = useQuery({
    enabled: /^[1-9]\d{5}$/.test(pincode) && !isWaiting,
    queryKey: ["reach", pincode, point?.latitude, point?.longitude],
    queryFn: () => request(reach, "POST", "/bookings/reach", { pincode, ...point }),
    staleTime: 60_000,
    // Sending the form asks again, and says so if it cannot be answered.
    retry: false,
  });
  const isRefused = query.data?.status === "OUTSIDE" || query.data?.status === "UNKNOWN";
  return (
    <p role="status" className={`empty:hidden sm:col-span-2 ${isRefused ? "font-medium text-terracotta" : ""}`}>
      {query.data?.message}
    </p>
  );
}
