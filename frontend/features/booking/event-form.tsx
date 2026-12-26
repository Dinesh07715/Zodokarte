"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Loading, Select, TextArea, TextField } from "@/components/form";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useSession } from "@/features/auth/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { contactFields, optionalText, pincodeText } from "@/lib/fields";
import { longDate } from "@/lib/format";
import { eventCheck, EVENT_TYPE_NAMES, EVENT_TYPES, SLOT_NAMES, SLOTS } from "./api";
import type { BookingRules } from "./booking-wizard";
import { Calendar } from "./calendar";

const eventSchema = ({ minGuests, maxGuests }: BookingRules) => {
  const guestText = `Enter a number from ${minGuests} to ${maxGuests}.`;
  return z.object({
    ...contactFields,
    guests: z.string().trim().regex(/^\d+$/, guestText).transform(Number).pipe(z.number().min(minGuests, guestText).max(maxGuests, guestText)),
    eventType: z.enum(EVENT_TYPES, "Choose what you are celebrating."),
    slot: z.enum(SLOTS),
    date: z.string().min(1, "Choose a date."),
    pincode: pincodeText,
    lift: z.enum(["", "yes", "no"]),
    floorNumber: optionalText(50),
    parkingInfo: optionalText(300),
    lessSpice: z.boolean(),
    jainFood: z.boolean(),
    instructions: optionalText(1000),
  });
};
type Schema = ReturnType<typeof eventSchema>;
type Input = Omit<z.input<Schema>, "eventType"> & { eventType: "" | z.input<Schema>["eventType"] };

/** The API's shape of the same answers. */
const toPayload = (v: z.output<Schema>) => ({
  eventDate: v.date,
  slot: v.slot,
  eventType: v.eventType,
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
  const usual = event ? undefined : addresses.find((a) => a.isDefault);
  const { register, handleSubmit, formState, setValue, control } = useForm<Input, unknown, z.output<Schema>>({
    resolver: zodResolver(eventSchema(rules)) as never,
    defaultValues: event?.typed ?? {
      guests: "",
      eventType: "",
      slot: "LUNCH",
      date: "",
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
  const [guestText, slot, date] = useWatch({ control, name: ["guests", "slot", "date"] });
  const guests = /^\d+$/.test(guestText.trim()) ? Number(guestText) : 0;
  const guestsAreValid = guests >= rules.minGuests && guests <= rules.maxGuests;

  const saved = useState(usual?.id ?? "");
  const [, setSavedId] = saved;
  const place = useChosenPlace(usual ?? event?.payload.venue, ({ addressLine, city, state, pincode }) => {
    setSavedId("");
    for (const [field, value] of Object.entries({ addressLine, city: city ?? "", state: state ?? "", pincode: pincode ?? "" })) {
      setValue(field as "addressLine", value, { shouldValidate: isSubmitted });
    }
  });
  const choice = useAddressChoice(addresses, saved, (picked) => {
    const values = picked ? { ...addressFields(picked), pincode: picked.pincode } : { addressLine: "", landmark: "", state: "", pincode: "" };
    place.set(picked);
    for (const [field, value] of Object.entries(values)) setValue(field as keyof typeof values, value, { shouldValidate: isSubmitted });
  });

  const check = useMutation({
    mutationFn: ({ payload: { eventDate, slot, guestCount, venue } }: Omit<CheckedEvent, "isDeliveryChecked">) =>
      request(eventCheck, "POST", "/bookings/check", { eventDate, slot, guestCount, pincode: venue.pincode, placeId: venue.placeId }),
    onSuccess: ({ isDeliveryChecked }, checked) => onAvailable({ ...checked, isDeliveryChecked }),
    // The calendar was drawn earlier; the date may have been taken since.
    onError: () => void queryClient.invalidateQueries({ queryKey: ["availability"] }),
  });
  const submit = async (values: z.output<Schema>) => {
    const payload = { ...toPayload(values), venue: place.complete(toPayload(values).venue) };
    const { name, phone } = values;
    if (!(await choice.keep({ name, phone, ...payload.venue }))) return;
    check.mutate({ payload, typed: { ...values, guests: String(values.guests), addressLine: payload.venue.addressLine } });
  };

  return (
    <form noValidate className="space-y-10" onChange={() => check.isError && check.reset()} onSubmit={(event) => void handleSubmit(submit)(event)}>
      <fieldset className="space-y-6">
        <legend className="mb-3 font-display text-2xl text-green">Your event</legend>
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField
            label="Number of guests"
            inputMode="numeric"
            hint={`${rules.minGuests} to ${rules.maxGuests}`}
            error={guestText && !guestsAreValid ? `Enter a number from ${rules.minGuests} to ${rules.maxGuests}.` : errors.guests?.message}
            {...register("guests", { onChange: () => setValue("date", "") })}
          />
          <Select label="Event type" error={errors.eventType?.message} {...register("eventType")}>
            <option value="">Choose one</option>
            {EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVENT_TYPE_NAMES[type]}
              </option>
            ))}
          </Select>
          <Select label="Meal" {...register("slot", { onChange: () => setValue("date", "") })}>
            {SLOTS.map((s) => (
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
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        {user && place.search}
        <AddressField onChoose={place.choose} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
        <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" error={errors.pincode?.message} {...register("pincode")} />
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
        <legend className="mb-3 font-display text-2xl text-green">Contact</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this booking." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Email (optional)" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-display text-2xl text-green">Food needs</legend>
        <Checkbox label="Less spice" {...register("lessSpice")} />
        <Checkbox label="Jain food" {...register("jainFood")} />
        <TextArea className="mt-3" label="Anything else (optional)" error={errors.instructions?.message} {...register("instructions")} />
      </fieldset>
      <ErrorNotice error={check.error}>
        <p className="mt-1 font-normal">Change the date or the details above, and check again.</p>
      </ErrorNotice>
      <Button type="submit" busy={check.isPending || choice.isPending}>
        Check availability
      </Button>
    </form>
  );
}
