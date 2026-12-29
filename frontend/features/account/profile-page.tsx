"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { LoadingArea, LoadState } from "@/components/loading";
import { PageHeader } from "@/components/section";
import { AddressesSkeleton } from "@/components/site-skeletons";
import { FieldsSkeleton, SimpleRowsSkeleton } from "@/components/skeletons";
import { googleProblem, useNeedsPhone, useSignInMethods } from "@/features/auth/api";
import { AccountNav, CustomerOnly } from "@/features/auth/customer-only";
import { GoogleLink } from "@/features/auth/google-link";
import { SignOutButton } from "@/features/auth/login-page";
import { OtpForm } from "@/features/auth/otp-form";
import { PAYMENT_STATUS_NAMES, PURPOSE_NAMES } from "@/features/payments/api";
import { AddressField } from "@/features/places/address-field";
import { useChosenPlace } from "@/features/places/use-chosen-place";
import { request } from "@/lib/browser-api";
import { contactFields, optionalEmail, optionalText, pincodeText } from "@/lib/fields";
import { dateTime, phoneNumber, rupees } from "@/lib/format";
import { detailsPath } from "@/lib/navigation";
import { addressFields, addressName, localPhone, payments, profile, useAddressChange, useAddresses, type Address, type Profile } from "./api";
import { PROFILE_KEY, ProfilePhoto, useProfile } from "./profile-photo";

export const ProfilePage = () => (
  <CustomerOnly
    path="/profile"
    loading={
      <LoadingArea label="your details">
        <FieldsSkeleton count={2} />
        <h2 className="mt-14 mb-5 text-2xl text-green">Saved addresses</h2>
        <AddressesSkeleton />
      </LoadingArea>
    }
    frame={(content) => (
      <>
        <PageHeader title="Profile">
          <AccountNav current="/profile" />
        </PageHeader>
        <div className="container-page pb-20">
          <div className="max-w-4xl space-y-14">{content}</div>
        </div>
      </>
    )}
  >
    <Profile />
    <Addresses />
    <Payments />
    <SignOutButton to="/" />
  </CustomerOnly>
);

function Profile() {
  const query = useProfile();
  const needsPhone = useNeedsPhone(query.data);
  return (
    <section>
      <h2 className="mb-5 text-2xl text-green">Your details</h2>
      {query.data ? (
        <>
          <ProfilePhoto saved={query.data} />
          <ProfileForm saved={query.data} />
        </>
      ) : (
        <LoadState query={query} label="your details">
          <FieldsSkeleton count={2} />
        </LoadState>
      )}
      {query.data && needsPhone && (
        <div className="mt-8 space-y-3">
          <p>Add your mobile number to sign in with a code as well, and find the same bookings and orders.</p>
          <OtpForm connect onSignedIn={() => void query.refetch()} />
        </div>
      )}
    </section>
  );
}

const profileSchema = z.object({ name: contactFields.name, email: optionalEmail });

function ProfileForm({ saved }: { saved: Profile }) {
  const queryClient = useQueryClient();
  const methods = useSignInMethods();
  const problem = googleProblem(useSearchParams().get("google"));
  const { register, handleSubmit, reset, formState } = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: saved.name ?? "", email: saved.email ?? "" } });
  const save = useMutation({
    mutationFn: (values: z.output<typeof profileSchema>) => request(profile, "PUT", "/account/profile", values),
    onSuccess: (updated) => {
      queryClient.setQueryData(PROFILE_KEY, updated);
      reset({ name: updated.name ?? "", email: updated.email ?? "" });
      // Booking and checkout start from these details.
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    },
  });
  return (
    <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={(event) => void handleSubmit((values) => save.mutate(values))(event)}>
      <TextField label="Name" autoComplete="name" error={formState.errors.name?.message} {...register("name")} />
      <TextField label="Email (optional)" type="email" autoComplete="email" error={formState.errors.email?.message} {...register("email")} />
      <p className="sm:col-span-2">
        {saved.phone && (
          <>
            Mobile number <strong className="font-semibold">{phoneNumber(saved.phone)}</strong>. You sign in with it, so it cannot be changed here.
          </>
        )}
        {saved.googleEmail && (
          <span className="block">
            Google account <strong className="font-semibold [overflow-wrap:anywhere]">{saved.googleEmail}</strong>. You can sign in with it.
          </span>
        )}
      </p>
      {!saved.googleEmail && methods.data?.google && (
        <div className="space-y-3 sm:col-span-2">
          <p>Connect your Google account to sign in without a code.</p>
          <GoogleLink next="/profile" connect>
            Connect Google
          </GoogleLink>
        </div>
      )}
      {problem && <p role="alert" className="font-medium text-terracotta sm:col-span-2">{problem}</p>}
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <Button type="submit" busy={save.isPending}>
          Save details
        </Button>
        <p role="status">{save.isSuccess && !formState.isDirty && "Saved."}</p>
      </div>
      <div className="empty:hidden sm:col-span-2">
        <ErrorNotice error={save.error} />
      </div>
    </form>
  );
}

function Addresses() {
  const query = useAddresses();
  const change = useAddressChange();
  /** An address id, "new" or nothing open. */
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <section>
      <h2 className="mb-5 text-2xl text-green">Saved addresses</h2>
      <LoadState query={query} label="your saved addresses">
        <AddressesSkeleton />
      </LoadState>
      <ErrorNotice error={change.error} />
      {query.data?.length === 0 && editing !== "new" && <p className="mb-5 text-lg">You have no saved addresses yet.</p>}
      <ul className="mb-6 grid gap-4 md:grid-cols-2">
        {query.data?.map((a) =>
          editing === a.id ? (
            <li key={a.id} className="md:col-span-2">
              <AddressForm address={a} onClose={() => setEditing(null)} />
            </li>
          ) : (
            <li key={a.id} className="flex flex-col rounded-lg border border-line bg-white p-5">
              <h3 className="text-xl text-green">{addressName(a)}</h3>
              {a.isDefault && <p className="font-semibold text-terracotta">Default</p>}
              <address className="mt-2 grow not-italic">
                {a.addressLine}
                {a.landmark && `, near ${a.landmark}`}, {a.city}
                {a.state && `, ${a.state}`} {a.pincode}
                <span className="block text-muted">
                  {a.name}, {phoneNumber(a.phone)}
                </span>
              </address>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {removing === a.id ? (
                  <>
                    <p>Remove this address?</p>
                    <Button variant="danger" busy={change.isPending} onClick={() => change.mutate({ type: "remove", id: a.id })}>
                      Yes, remove it
                    </Button>
                    <Button variant="secondary" onClick={() => setRemoving(null)}>
                      Keep it
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="secondary" aria-label={`Edit ${addressName(a)}`} onClick={() => setEditing(a.id)}>
                      Edit
                    </Button>
                    {!a.isDefault && (
                      <Button variant="secondary" aria-label={`Make default: ${addressName(a)}`} busy={change.isPending} onClick={() => change.mutate({ type: "default", id: a.id })}>
                        Make default
                      </Button>
                    )}
                    <Button variant="danger" aria-label={`Remove ${addressName(a)}`} onClick={() => setRemoving(a.id)}>
                      Remove
                    </Button>
                  </>
                )}
              </div>
            </li>
          ),
        )}
      </ul>
      {editing === "new" ? (
        <AddressForm onClose={() => setEditing(null)} />
      ) : (
        query.data && (
          <Button variant="secondary" onClick={() => setEditing("new")}>
            Add an address
          </Button>
        )
      )}
    </section>
  );
}

const { name, phone, addressLine, landmark, city, state } = contactFields;
const addressSchema = z.object({ label: optionalText(50), name, phone, addressLine, landmark, city, state, pincode: pincodeText });

function AddressForm({ address, onClose }: { address?: Address; onClose: () => void }) {
  const change = useAddressChange();
  const { register, handleSubmit, formState, setValue, getValues, control } = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: address
      ? { ...addressFields(address), label: address.label ?? "", phone: localPhone(address.phone), pincode: address.pincode }
      : { label: "", name: "", phone: "", addressLine: "", landmark: "", city: "", state: "", pincode: "" },
  });
  const { errors } = formState;
  const place = useChosenPlace(address, {
    pincode: useWatch({ control, name: "pincode" }).trim(),
    getAddressLine: () => getValues("addressLine"),
    onChoose: ({ addressLine, city, state, pincode }) => {
      for (const [field, value] of Object.entries({ addressLine, city: city ?? "", state: state ?? "", pincode: pincode ?? "" })) {
        setValue(field as "addressLine", value, { shouldValidate: formState.isSubmitted });
      }
    },
  });
  const save = (values: z.output<typeof addressSchema>) => {
    const body = place.complete(values);
    change.mutate(address ? { type: "save", id: address.id, body } : { type: "add", body }, { onSuccess: onClose });
  };
  return (
    <form noValidate aria-label={address ? `Edit ${addressName(address)}` : "New address"} className="grid gap-5 rounded-lg bg-sand p-6 sm:grid-cols-2" onSubmit={(event) => void handleSubmit(save)(event)}>
      <TextField className="sm:col-span-2" label="Name for this address (optional)" hint="Such as Home or Office" error={errors.label?.message} {...register("label")} />
      <TextField label="Who receives the food" autoComplete="name" error={errors.name?.message} {...register("name")} />
      <TextField label="Mobile number" type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
      <AddressField {...place.field} className="sm:col-span-2" label="Address" hint="House or flat, building, street and area" autoComplete="street-address" error={errors.addressLine?.message} {...register("addressLine")} />
      {place.map}
      <TextField label="Landmark (optional)" error={errors.landmark?.message} {...register("landmark")} />
      <TextField label="City" autoComplete="address-level2" error={errors.city?.message} {...register("city")} />
      <TextField label="State (optional)" autoComplete="address-level1" error={errors.state?.message} {...register("state")} />
      <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" error={errors.pincode?.message} {...register("pincode")} />
      <div className="empty:hidden sm:col-span-2">
        <ErrorNotice error={change.error} />
      </div>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <Button type="submit" busy={change.isPending || place.isPending}>
          Save address
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </form>
  );
}


function Payments() {
  const query = useQuery({ queryKey: ["payments"], queryFn: () => request(payments, "GET", "/account/payments") });
  return (
    <section>
      <h2 className="mb-5 text-2xl text-green">Payments</h2>
      <LoadState query={query} label="your payments">
        <SimpleRowsSkeleton count={2} />
      </LoadState>
      {query.data?.length === 0 && <p className="text-lg">No payments yet.</p>}
      <ul className="divide-y divide-line">
        {query.data?.map((p, i) => (
          <li key={i} className="flex flex-wrap justify-between gap-x-6 py-4">
            <div>
              <p>
                {PURPOSE_NAMES[p.purpose]},{" "}
                <Link href={detailsPath(p.reference)} className="font-semibold text-green hover:underline">
                  {p.reference}
                </Link>
              </p>
              <p className="text-muted">{dateTime(p.at)}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold">{rupees(p.amount)}</p>
              <p className="text-terracotta">
                {PAYMENT_STATUS_NAMES[p.status]}
                {Number(p.refundedAmount) > 0 && `: ${rupees(p.refundedAmount)}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
