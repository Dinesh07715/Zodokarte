"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Checkbox, Loading, Select, TextArea, TextField } from "@/components/form";
import { useAddressChoice } from "@/features/account/address-choice";
import { addressFields, localPhone, useAddresses, type Address } from "@/features/account/api";
import { useChosenPlace } from "@/features/places/use-chosen-place";
import { contactFields, optionalText, pincodeText } from "@/lib/fields";

const schema = z.object({
  ...contactFields,
  pincode: pincodeText,
  lift: z.enum(["", "yes", "no"]),
  floorNumber: optionalText(50),
  parkingInfo: optionalText(300),
  lessSpice: z.boolean(),
  jainFood: z.boolean(),
  instructions: optionalText(1000),
  acceptedPolicy: z.literal(true, "Please accept the cancellation policy."),
});
type Input = z.input<typeof schema>;

/** The API's shape of the same answers. */
const toPayload = (v: z.output<typeof schema>) => ({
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
  acceptedPolicy: v.acceptedPolicy,
});
type Payload = ReturnType<typeof toPayload>;
export type DetailsPayload = Payload & { venue: Payload["venue"] & { placeId?: string } };

interface DetailsFormProps {
  user: { name: string | null; phone: string | null; email: string | null };
  policy: string;
  busy: boolean;
  onSubmit: (details: DetailsPayload) => void;
}

export function DetailsForm(props: DetailsFormProps) {
  const addresses = useAddresses();
  // Without the saved addresses, everything can still be typed.
  return addresses.isPending ? <Loading /> : <Fields {...props} addresses={addresses.data ?? []} />;
}

function Fields({ user, policy, busy, addresses, onSubmit }: DetailsFormProps & { addresses: Address[] }) {
  const usual = addresses.find((a) => a.isDefault);
  const { register, handleSubmit, formState, setValue } = useForm<Input, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user.name ?? "",
      phone: localPhone(user.phone),
      email: user.email ?? "",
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
  const { errors } = formState;
  const saved = useState(usual?.id ?? "");
  const [, setSavedId] = saved;
  const place = useChosenPlace(usual, ({ addressLine, city, state, pincode }) => {
    setSavedId("");
    for (const [field, value] of Object.entries({ addressLine, city: city ?? "", state: state ?? "", pincode: pincode ?? "" })) {
      setValue(field as "addressLine", value, { shouldValidate: formState.isSubmitted });
    }
  });
  const choice = useAddressChoice(addresses, saved, (picked) => {
    const values = picked ? { ...addressFields(picked), pincode: picked.pincode } : { addressLine: "", landmark: "", state: "", pincode: "" };
    place.set(picked);
    for (const [field, value] of Object.entries(values)) setValue(field as keyof typeof values, value, { shouldValidate: formState.isSubmitted });
  });
  const submit = async (values: z.output<typeof schema>) => {
    const { name, phone } = values;
    const venue = place.complete(toPayload(values).venue);
    if (await choice.keep({ name, phone, ...venue })) onSubmit({ ...toPayload(values), venue });
  };
  return (
    <form noValidate className="space-y-8" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" hint="For calls and messages about this booking." type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Email (optional)" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        {choice.picker}
        {place.search}
        <TextField className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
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
        {choice.keeper}
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-display text-2xl text-green">Food needs</legend>
        <Checkbox label="Less spice" {...register("lessSpice")} />
        <Checkbox label="Jain food" {...register("jainFood")} />
        <TextArea className="mt-3" label="Anything else (optional)" error={errors.instructions?.message} {...register("instructions")} />
      </fieldset>
      <section aria-labelledby="policy-title">
        <h3 id="policy-title" className="text-2xl text-green">Cancellation policy</h3>
        <p className="mt-2 whitespace-pre-line">{policy}</p>
        <Checkbox label="I accept the cancellation policy" error={errors.acceptedPolicy?.message} {...register("acceptedPolicy")} />
      </section>
      <Button type="submit" busy={busy || choice.isPending}>
        Send booking request
      </Button>
    </form>
  );
}
