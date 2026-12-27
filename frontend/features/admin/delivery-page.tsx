"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { z } from "zod";
import { Button, Checkbox, ErrorNotice, Loading, TextField } from "@/components/form";
import { distance, PACKAGING_NAMES, PACKAGINGS } from "@/features/snacks/schemas";
import { request } from "@/lib/browser-api";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminDelivery, useChange, type AdminZone } from "./api";

const KEY = ["admin", "delivery"];

export function DeliveryPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(adminDelivery, "GET", "/admin/delivery") });
  if (query.isPending) return <Loading />;
  if (!query.data) return <ErrorNotice error={query.error} />;
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Delivery">
        <p>What can be sent how far, and what it costs. Distances are always by road from the kitchen.</p>
      </AdminTitle>
      {query.data.maps && <MapsUsage maps={query.data.maps} />}
      <ZonesForm key={JSON.stringify(query.data.zones)} zones={query.data.zones} />
      <Pincodes pincodes={query.data.pincodes} />
    </div>
  );
}

const APIS = { suggestions: "Address search", placeDetails: "Chosen addresses", geocoding: "Addresses at a pin", routes: "Road distances" } as const;
function MapsUsage({ maps }: { maps: NonNullable<z.output<typeof adminDelivery>["maps"]> }) {
  return (
    <section aria-labelledby="maps-title" className="mb-10 rounded-lg border border-line bg-white p-6">
      <h2 id="maps-title" className="text-2xl text-green">Google Maps</h2>
      {maps.isConnected ? (
        <>
          <p className="mt-2">Connected. Distances are worked out by road to the customer’s pin. A distance you enter for a PIN code below is used when there is no pin, and while Google cannot be reached.</p>
          {!maps.hasKitchen && <p className="mt-2 font-medium text-terracotta">Enter your kitchen location under Settings. Until then no road distance can be worked out.</p>}
          <dl className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {Object.entries(APIS).map(([key, name]) => (
              <div key={key} className="flex justify-between gap-4 border-b border-line py-1">
                <dt>{name}</dt>
                <dd className={maps.usage[key as keyof typeof APIS] >= maps.dailyLimit ? "font-semibold text-terracotta" : "font-semibold"}>
                  {maps.usage[key as keyof typeof APIS]} of {maps.dailyLimit}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-muted">Requests today, counted since the server last started. The full count and the bill are in Google Cloud.</p>
        </>
      ) : (
        <p className="mt-2">Not connected. Only the distances you enter for PIN codes below are used.</p>
      )}
    </section>
  );
}

const MONEY_FIELDS = [
  { key: "baseCharge", label: "Delivery charge", hint: "Per snack order and catering booking. 0 if delivery is free. Empty: not decided" },
  { key: "perKmCharge", label: "Extra charge per km", hint: "0 if there is none" },
  { key: "freeAboveAmount", label: "Free delivery from", hint: "Value of the snacks, or of the catering food. Empty: never free" },
  { key: "minOrderAmount", label: "Minimum order", hint: "0 if there is none. Empty: not decided" },
] as const;

type ZoneDraft = Omit<AdminZone, "maxKm" | (typeof MONEY_FIELDS)[number]["key"]> & Record<"maxKm" | (typeof MONEY_FIELDS)[number]["key"], string>;
const toDraft = (zone: AdminZone): ZoneDraft => ({
  ...zone,
  maxKm: zone.maxKm?.toString() ?? "",
  baseCharge: zone.baseCharge ?? "",
  freeAboveAmount: zone.freeAboveAmount ?? "",
  minOrderAmount: zone.minOrderAmount ?? "",
});
/** Empty means "not decided", never zero. */
const orNull = (text: string) => text.trim() || null;

function ZonesForm({ zones }: { zones: AdminZone[] }) {
  const [drafts, setDrafts] = useState(zones.map(toDraft));
  const save = useChange(adminDelivery, KEY);
  const update = (index: number, change: Partial<ZoneDraft>) => setDrafts(drafts.map((zone, i) => (i === index ? { ...zone, ...change } : zone)));
  return (
    <form
      className="space-y-8"
      onSubmit={(event) => {
        event.preventDefault();
        const body = drafts.map(({ id, name, allowedPackaging, isActive, ...z }) => ({
          id,
          name,
          allowedPackaging,
          isActive,
          maxKm: orNull(z.maxKm) && Number(z.maxKm),
          baseCharge: orNull(z.baseCharge),
          perKmCharge: z.perKmCharge.trim() || "0",
          freeAboveAmount: orNull(z.freeAboveAmount),
          minOrderAmount: orNull(z.minOrderAmount),
        }));
        save.mutate({ method: "PUT", path: "/admin/delivery/zones", body: { zones: body } });
      }}
    >
      {drafts.map((zone, i) => {
        const saved = zones[i]!;
        return (
          <fieldset key={zone.id} className="grid gap-5 rounded-lg border border-line bg-white p-6 sm:grid-cols-2">
            <legend className="px-2 font-display text-2xl text-green">{distance(saved)}</legend>
            <div className="sm:col-span-2">{saved.isPending ? <PendingBadge /> : <span className="text-muted">Orders can be taken</span>}</div>
            <TextField label="Name" required value={zone.name} onChange={(e) => update(i, { name: e.target.value })} />
            <TextField label="Up to how many km" hint={i === drafts.length - 1 ? "Included. Empty: no limit" : "Included. The next zone starts here"} inputMode="decimal" required={i < drafts.length - 1} value={zone.maxKm} onChange={(e) => update(i, { maxKm: e.target.value })} />
            {MONEY_FIELDS.map(({ key, label, hint }) => (
              <TextField key={key} label={`${label}, in rupees`} hint={hint} inputMode="decimal" value={zone[key]} onChange={(e) => update(i, { [key]: e.target.value })} />
            ))}
            <div role="group" aria-label="May be sent here" className="sm:col-span-2">
              <p className="font-medium">May be sent here</p>
              <div className="flex flex-wrap gap-x-8">
                {PACKAGINGS.map((kind) => (
                  <Checkbox
                    key={kind}
                    label={PACKAGING_NAMES[kind]}
                    checked={zone.allowedPackaging.includes(kind)}
                    onChange={(e) => update(i, { allowedPackaging: PACKAGINGS.filter((k) => (k === kind ? e.target.checked : zone.allowedPackaging.includes(k))) })}
                  />
                ))}
              </div>
            </div>
            <Checkbox label="We deliver here" checked={zone.isActive} onChange={(e) => update(i, { isActive: e.target.checked })} />
          </fieldset>
        );
      })}
      <ErrorNotice error={save.error} />
      <Button type="submit" busy={save.isPending}>
        Save delivery rules
      </Button>
    </form>
  );
}

function Pincodes({ pincodes }: { pincodes: { pincode: string; distanceKm: number; note?: string }[] }) {
  const empty = { pincode: "", distanceKm: "", note: "" };
  const [draft, setDraft] = useState(empty);
  const change = useChange(adminDelivery, KEY);
  return (
    <section className="mt-14">
      <h2 className="mb-2 text-2xl text-green">Road distances by PIN code</h2>
      <p className="mb-5 text-lg text-muted">Look up the driving distance from your kitchen on a map and enter it here. It is used instead of the maps provider&apos;s answer for the PIN code. When a customer chooses an exact address from the suggestions, the road distance to that address counts. Customers from PIN codes without a known distance are asked to contact you.</p>
      <form
        className="grid items-start gap-4 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PUT", path: `/admin/delivery/pincodes/${draft.pincode}`, body: { distanceKm: Number(draft.distanceKm), note: draft.note } }, { onSuccess: () => setDraft(empty) });
        }}
      >
        <TextField label="PIN code" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} required value={draft.pincode} onChange={(e) => setDraft({ ...draft, pincode: e.target.value.replace(/\D/g, "") })} />
        <TextField label="Kilometres by road" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" required value={draft.distanceKm} onChange={(e) => setDraft({ ...draft, distanceKm: e.target.value })} />
        <TextField label="Note (optional)" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        <Button type="submit" variant="secondary" busy={change.isPending} className="sm:justify-self-start">
          Save distance
        </Button>
      </form>
      <div className="mt-4 empty:hidden">
        <ErrorNotice error={change.error} />
      </div>
      <ul className="mt-6 divide-y divide-line">
        {pincodes.map((p) => (
          <li key={p.pincode} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <strong className="font-semibold">{p.pincode}</strong>: {p.distanceKm} km{p.note && `, ${p.note}`}
            </span>
            <Button variant="danger" busy={change.isPending} onClick={() => change.mutate({ method: "DELETE", path: `/admin/delivery/pincodes/${p.pincode}` })} aria-label={`Remove ${p.pincode}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
