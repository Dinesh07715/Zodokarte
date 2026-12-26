"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Loading, Select, TextArea, TextField } from "@/components/form";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useSession } from "@/features/auth/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace, type Chosen } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { contactFields, optionalText, pincodeText } from "@/lib/fields";
import { plainTime } from "@/features/contact/hours";
import { draftStore } from "@/lib/draft";
import { longDate } from "@/lib/format";
import { eventCheck, reach, SLOT_NAMES, SLOTS } from "./api";
import type { BookingRules } from "./booking-wizard";
import { Calendar } from "./calendar";
import { scheduleErrors, timesBetween } from "./schedule";

const TIMES = ["eventStart", "delivery", "serving", "setup"] as const;
/** The last time offered: an event belongs to one day. */
const DAY_END = "23:30";

const eventSchema = ({ minGuests, maxGuests }: BookingRules) => {
  const guestText = `Enter a number from ${minGuests} to ${maxGuests}.`;
  const fields = z.object({
    ...contactFields,
    guests: z.string().trim().regex(/^\d+$/, guestText).transform(Number).pipe(z.number().min(minGuests, guestText).max(maxGuests, guestText)),
    slot: z.enum(SLOTS),
    date: z.string().min(1, "Choose a date."),
    eventStart: z.string().min(1, "Choose when the event starts."),
    delivery: z.string().min(1, "Choose when the food should arrive."),
    serving: z.string().min(1, "Choose when the food is served."),
    setup: z.string(),
    pincode: pincodeText,
    lift: z.enum(["", "yes", "no"]),
    floorNumber: optionalText(50),
    parkingInfo: optionalText(300),
    lessSpice: z.boolean(),
    jainFood: z.boolean(),
    instructions: optionalText(1000),
  });
  // Beside the field, and also while other fields are still empty.
  return fields.check(
    ...TIMES.map((path) => z.superRefine<z.infer<typeof fields>>((values, context) => void (scheduleErrors(values)[path] && context.addIssue({ code: "custom", path: [path], message: scheduleErrors(values)[path] })))),
  );
};
type Schema = ReturnType<typeof eventSchema>;
type Input = z.input<Schema>;
const drafts = draftStore<{ typed: Input; place?: Chosen }>("event", 1);

/** The API's shape of the same answers. */
const toPayload = (v: z.output<Schema>) => ({
  eventDate: v.date,
  slot: v.slot,
  schedule: { eventStart: v.eventStart, delivery: v.delivery, serving: v.serving, setup: v.setup || undefined },
  guestCount: v.guests,
  contact: { name: v.name, phone: v.phone, email: v.email },
  venue: { addressLine: v.addressLine, landmark: v.landmark, city: v.city, state: v.state, pincode: v.pincode },
  needs: {
    lessSpice: v.lessSpice,
    jainFood: v.jainFood,
    hasLiftAccess: v.lift ? v.lift === "yes" : undefined,
    floorNumber: v.floorNumber,
    parkingInfo: v.parkingInfo,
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
  today: string;
  event: CheckedEvent | null;
  onAvailable: (event: CheckedEvent) => void;
}

/** What we must know before a menu makes sense. The API decides whether the event can be booked. */
export function EventForm(props: EventFormProps) {
  const session = useSession();
  const user = session.data?.user?.role === "CUSTOMER" ? session.data.user : null;
  const addresses = useAddresses(!!user);
  // Visitors who are not signed in type everything, as does anyone whose addresses cannot be read.
  return session.isPending || (user && addresses.isPending) ? <Loading /> : <Fields {...props} user={user} addresses={addresses.data ?? []} />;
}

function Fields({ rules, today, event, onAvailable, user, addresses }: EventFormProps & { user: { name: string | null; phone: string | null; email: string | null } | null; addresses: Address[] }) {
  const queryClient = useQueryClient();
  const offered = SLOTS.filter((s) => rules.windows[s]);
  const [draft] = useState(drafts.read);
  const usual = draft || event ? undefined : addresses.find((a) => a.isDefault);
  const { register, handleSubmit, formState, setValue, getValues, control } = useForm<Input, unknown, z.output<Schema>>({
    resolver: zodResolver(eventSchema(rules)) as never,
    defaultValues: draft?.typed ?? event?.typed ?? {
      guests: "",
      slot: offered[0] ?? "LUNCH",
      date: "",
      eventStart: "",
      delivery: "",
      serving: "",
      setup: "",
      name: user?.name ?? "",
      phone: localPhone(user?.phone ?? null),
      email: user?.email ?? "",
      addressLine: "",
      landmark: "",
      city: "Hyderabad",
      state: "",
      pincode: "",
      lift: "",
      floorNumber: "",
      parkingInfo: "",
      lessSpice: false,
      jainFood: false,
      instructions: "",
      ...(usual && { ...addressFields(usual), pincode: usual.pincode }),
    },
  });
  const { errors, isSubmitted } = formState;
  const [guestText, slot, date, pincode, delivery] = useWatch({ control, name: ["guests", "slot", "date", "pincode", "delivery"] });
  const window = rules.windows[slot];
  const guests = /^\d+$/.test(guestText.trim()) ? Number(guestText) : 0;
  const guestsAreValid = guests >= rules.minGuests && guests <= rules.maxGuests;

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
    mutationFn: ({ payload: { eventDate, slot, guestCount, schedule, venue } }: Omit<CheckedEvent, "isDeliveryChecked">) =>
      request(eventCheck, "POST", "/bookings/check", { eventDate, slot, guestCount, schedule, pincode: venue.pincode, placeId: venue.placeId }),
    onSuccess: ({ isDeliveryChecked }, checked) => {
      drafts.forget();
      onAvailable({ ...checked, isDeliveryChecked });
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
      <fieldset className="space-y-6">
        <legend className="mb-3 font-display text-2xl text-green">Your event</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Number of guests"
            inputMode="numeric"
            hint={`${rules.minGuests} to ${rules.maxGuests}`}
            error={guestText && !guestsAreValid ? `Enter a number from ${rules.minGuests} to ${rules.maxGuests}.` : errors.guests?.message}
            {...register("guests", { onChange: () => setValue("date", "") })}
          />
          <Select
            label="Meal"
            {...register("slot", {
              onChange: () => {
                for (const field of ["date", ...TIMES] as const) setValue(field, "");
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
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Timings</legend>
        <TimeSelect label="Event starts at" times={timesBetween("00:00", DAY_END)} error={errors.eventStart?.message} {...register("eventStart", { deps: ["serving"] })} />
        <TimeSelect
          label="Food should arrive at"
          hint={window && `We deliver ${SLOT_NAMES[slot].toLowerCase()} between ${plainTime(window.start)} and ${plainTime(window.end)}.`}
          times={window ? timesBetween(window.start, window.end) : []}
          error={errors.delivery?.message}
          {...register("delivery", { deps: ["serving"] })}
        />
        <TimeSelect label="Food is served at" times={timesBetween(delivery || (window?.start ?? "00:00"), DAY_END)} error={errors.serving?.message} {...register("serving", { deps: ["setup"] })} />
        <TimeSelect label="Setting up at (optional)" hint="Only if tables or counters are set up before the food is served." times={timesBetween("00:00", DAY_END)} error={errors.setup?.message} {...register("setup")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        {user && place.search}
        <AddressField {...place.field} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        {place.map}
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
        <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" error={errors.pincode?.message} {...register("pincode")} />
        <Reach pincode={pincode.trim()} />
        <TextField label="Floor (optional)" error={errors.floorNumber?.message} {...register("floorNumber")} />
        <Select label="Is there a lift?" {...register("lift")}>
          <option value="">Not sure</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </Select>
        <TextField label="Parking (optional)" error={errors.parkingInfo?.message} {...register("parkingInfo")} />
        {user && choice.keeper}
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact person</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this booking." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Email (optional)" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-display text-2xl text-green">Food needs</legend>
        <Checkbox label="Less spice" {...register("lessSpice")} />
        <Checkbox label="Jain food" {...register("jainFood")} />
        <TextArea className="mt-3" label="Special instructions (optional)" error={errors.instructions?.message} {...register("instructions")} />
      </fieldset>
      <ErrorNotice error={check.error}>
        <p className="mt-1 font-normal">Change the date or the details above, and check again.</p>
      </ErrorNotice>
      <Button type="submit" busy={check.isPending || choice.isPending || place.isPending}>
        Check availability
      </Button>
    </form>
  );
}

const TimeSelect = ({ times, ...props }: ComponentProps<typeof Select> & { times: string[] }) => (
  <Select {...props}>
    <option value="">Choose a time</option>
    {times.map((time) => (
      <option key={time} value={time}>
        {plainTime(time)}
      </option>
    ))}
  </Select>
);

/** Whether we cater there, as soon as the PIN code is known. Finding an address says nothing about that. */
function Reach({ pincode }: { pincode: string }) {
  const query = useQuery({
    enabled: /^[1-9]\d{5}$/.test(pincode),
    queryKey: ["reach", pincode],
    queryFn: () => request(reach, "POST", "/bookings/reach", { pincode }),
    staleTime: 60_000,
    // "Check availability" asks again, and says so if it cannot be answered.
    retry: false,
  });
  const isRefused = query.data?.status === "OUTSIDE" || query.data?.status === "UNKNOWN";
  return (
    <p role="status" className={`empty:hidden sm:col-span-2 ${isRefused ? "font-medium text-terracotta" : ""}`}>
      {query.data?.message}
    </p>
  );
}
