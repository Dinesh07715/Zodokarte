"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Checkbox, Select, TextArea, TextField } from "@/components/form";

const required = (message: string, max: number) => z.string().trim().min(1, message).max(max);
const optional = (max: number) => z.string().trim().max(max);

const schema = z.object({
  name: required("Enter your name.", 100),
  phone: z.string().trim().regex(/^(\+?91[\s-]?|0)?[6-9](\s?\d){9}$/, "Enter a 10-digit Indian mobile number."),
  email: z.union([z.literal(""), z.email("Enter a valid email address, or leave this empty.")]),
  addressLine: required("Enter the address for delivery.", 500),
  landmark: optional(200),
  city: required("Enter the city.", 100),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code."),
  lift: z.enum(["", "yes", "no"]),
  floorNumber: optional(50),
  parkingInfo: optional(300),
  lessSpice: z.boolean(),
  jainFood: z.boolean(),
  instructions: optional(1000),
  acceptedPolicy: z.literal(true, "Please accept the cancellation policy."),
});
type Input = z.input<typeof schema>;

/** The API's shape of the same answers. */
const toPayload = (v: z.output<typeof schema>) => ({
  contact: { name: v.name, phone: v.phone, email: v.email },
  venue: { addressLine: v.addressLine, landmark: v.landmark, city: v.city, pincode: v.pincode },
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
export type DetailsPayload = ReturnType<typeof toPayload>;

export function DetailsForm({ user, policy, busy, onSubmit }: { user: { name: string | null; phone: string | null }; policy: string; busy: boolean; onSubmit: (details: DetailsPayload) => void }) {
  const { register, handleSubmit, formState } = useForm<Input, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user.name ?? "",
      phone: user.phone?.replace(/^\+91/, "") ?? "",
      email: "",
      addressLine: "",
      landmark: "",
      city: "Hyderabad",
      pincode: "",
      lift: "",
      floorNumber: "",
      parkingInfo: "",
      lessSpice: false,
      jainFood: false,
      instructions: "",
    },
  });
  const { errors } = formState;
  return (
    <form noValidate className="space-y-8" onSubmit={(event) => void handleSubmit((values) => onSubmit(toPayload(values)))(event)}>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Contact</legend>
        <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
        <TextField label="Mobile number" type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
        <TextField label="Email (optional)" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-2xl text-green">Where to deliver</legend>
        <TextField className="sm:col-span-2" label="Address" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
        <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
        <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
        <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" error={errors.pincode?.message} {...register("pincode")} />
        <TextField label="Floor (optional)" error={errors.floorNumber?.message} {...register("floorNumber")} />
        <Select label="Is there a lift?" {...register("lift")}>
          <option value="">Not sure</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </Select>
        <TextField label="Parking (optional)" error={errors.parkingInfo?.message} {...register("parkingInfo")} />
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
      <Button type="submit" busy={busy}>
        Send booking request
      </Button>
    </form>
  );
}
