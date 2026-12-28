"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, TextField } from "@/components/form";
import { distance, PACKAGING_NAMES, PACKAGINGS } from "@/features/snacks/schemas";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminDelivery, requestChange, useChange, type AdminZone, type CategoryDelivery } from "./api";
import { LoadState } from "@/components/loading";
import { DeliverySkeleton } from "./skeletons";

const KEY = ["admin", "delivery"];

export function DeliveryPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(adminDelivery, "GET", "/admin/delivery") });
  if (!query.data) {
    return (
      <div className="max-w-4xl">
        <AdminTitle title="Delivery Settings" />
        <LoadState query={query} label="delivery settings">
          <DeliverySkeleton />
        </LoadState>
      </div>
    );
  }
  const { catering, snacks, zones, pincodes, maps } = query.data;
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Delivery Settings">
        <p>Catering and snacks have their own delivery charges. Saving one never changes the other. Bookings and orders already made keep their charge.</p>
      </AdminTitle>
      {!catering || !snacks ? (
        <p role="alert" className="mb-10 rounded-lg bg-sand p-6 text-lg">The server is being updated. Please reload this page in a few minutes to change delivery charges.</p>
      ) : (
        <div className="mb-14 space-y-12">
          <Category id="catering" title="Catering delivery settings" about="For catering bookings only.">
            <TariffForm key={JSON.stringify(catering.tariff)} category="catering" {...catering} />
            <FarthestEvent key={catering.maxDistanceKm} km={catering.maxDistanceKm} />
          </Category>
          <Category id="snacks" title="Snacks delivery settings" about="For snack orders only.">
            <TariffForm key={JSON.stringify(snacks.tariff)} category="snacks" {...snacks} />
            <ZonesForm key={JSON.stringify(zones)} zones={zones} />
          </Category>
        </div>
      )}
      <h2 className="mb-2 text-3xl text-green">Road distances</h2>
      <p className="mb-6 text-lg text-muted">How far an address is. This is the same for catering and snacks; what a kilometre costs is set above.</p>
      {maps && <MapsUsage maps={maps} />}
      <Pincodes pincodes={pincodes} />
    </div>
  );
}

function Category({ id, title, about, children }: { id: string; title: string; about: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="overflow-hidden rounded-lg border-2 border-green bg-cream">
      <header className="bg-green px-5 py-4 text-white sm:px-6">
        <h2 id={`${id}-title`} className="text-2xl">{title}</h2>
        <p>{about}</p>
      </header>
      <div className="space-y-10 p-5 sm:p-6">{children}</div>
    </section>
  );
}

const isAmount = (text: string) => /^\d{1,8}(\.\d{1,2})?$/.test(text);
const EMPTY = { minCharge: "", maxCharge: "", perKmCharge: "" };
type Tariff = typeof EMPTY;
/** What is wrong with a tariff, by field. The API checks the same. */
function tariffErrors({ minCharge, maxCharge, perKmCharge }: Tariff): Partial<Tariff> {
  const errors: Partial<Tariff> = {};
  const isCharge = (text: string) => isAmount(text) && Number(text) > 0;
  if (!isCharge(minCharge)) errors.minCharge = "Enter an amount above 0, such as 50.";
  if (!isCharge(maxCharge)) errors.maxCharge = "Enter an amount above 0, such as 50.";
  else if (isCharge(minCharge) && Number(minCharge) > Number(maxCharge)) errors.maxCharge = "The maximum must not be below the minimum.";
  if (!isAmount(perKmCharge)) errors.perKmCharge = "Enter an amount, such as 8 or 8.50.";
  return errors;
}
/** To show what a tariff means. Customers are always charged what the API works out. */
const chargeFor = (tariff: Tariff, km: number) => Math.min(Number(tariff.maxCharge), Math.max(Number(tariff.minCharge), Math.round(Number(tariff.perKmCharge) * km * 100) / 100));

function TariffForm({ category, tariff, earlier }: CategoryDelivery & { category: "catering" | "snacks" }) {
  const [draft, setDraft] = useState<Tariff>(tariff ?? EMPTY);
  const [isChecked, setIsChecked] = useState(false);
  const save = useChange(adminDelivery, KEY);
  const trimmed: Tariff = { minCharge: draft.minCharge.trim(), maxCharge: draft.maxCharge.trim(), perKmCharge: draft.perKmCharge.trim() };
  const errors = tariffErrors(trimmed);
  const isValid = Object.keys(errors).length === 0;
  const field = (key: keyof Tariff) => ({ inputMode: "decimal" as const, value: draft[key], error: isChecked ? errors[key] : undefined, onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value }) });
  return (
    <form
      noValidate
      aria-labelledby={`${category}-charges`}
      onSubmit={(event) => {
        event.preventDefault();
        setIsChecked(true);
        if (isValid) save.mutate({ method: "PUT", path: `/admin/delivery/${category}`, body: trimmed });
      }}
    >
      <h3 id={`${category}-charges`} className="text-xl text-green">{category === "catering" ? "Catering" : "Snacks"} delivery charges</h3>
      <p className="mt-1 mb-5 text-muted">Kilometres by road × the charge per kilometre, but never below the minimum or above the maximum. Delivery is never free.</p>
      {!tariff && (
        <div className="mb-5 space-y-2 rounded-md border-l-4 border-terracotta bg-white p-4">
          <PendingBadge />
          {earlier.length > 0 ? (
            <>
              <p>Until you save charges here, the earlier ones by distance still count, without free delivery:</p>
              <ul className="list-disc pl-5 marker:text-terracotta">
                {earlier.map((band) => (
                  <li key={band.minKm}>
                    {distance(band)}: {rupees(band.baseCharge ?? 0)}{Number(band.perKmCharge) > 0 && ` + ${rupees(band.perKmCharge)} per km`}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{category === "snacks" ? "Until you save charges here, snacks cannot be ordered." : "Until you save charges here, customers are told that the delivery charge is not known yet."}</p>
          )}
        </div>
      )}
      <div className="grid items-start gap-5 sm:grid-cols-3">
        <TextField label="Minimum delivery charge, in ₹" {...field("minCharge")} />
        <TextField label="Maximum delivery charge, in ₹" {...field("maxCharge")} />
        <TextField label="Charge per kilometre, in ₹" {...field("perKmCharge")} />
      </div>
      {isValid && <p className="mt-4">For example: {[5, 15, 30].map((km) => `${km} km costs ${rupees(chargeFor(trimmed, km))}`).join(", ")}.</p>}
      <div className="my-4 empty:hidden">
        <ErrorNotice error={save.error} />
      </div>
      <Button type="submit" busy={save.isPending} className="mt-2">
        Save {category} charges
      </Button>
      <p role="status" className="mt-2 font-medium text-green empty:hidden">{save.isSuccess && "Saved."}</p>
    </form>
  );
}

/** The answer is every setting. Nothing of it is needed here. */
const ANSWER = z.object({});
function FarthestEvent({ km }: { km: number | null }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(km?.toString() ?? "");
  const save = useMutation({
    mutationFn: () => requestChange(ANSWER, "PATCH", "/admin/settings", { values: { "catering.maxDistanceKm": draft.trim() ? Number(draft) : null } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });
  return (
    <form
      aria-labelledby="farthest-title"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <h3 id="farthest-title" className="mb-4 text-xl text-green">Catering service area</h3>
      <TextField className="max-w-md" label="Farthest event, in kilometres" hint="By road from your kitchen. Farther addresses are refused online, and so are PIN codes whose distance is not known. Empty: no limit, you check each address yourself." inputMode="decimal" pattern="\s*[0-9]+(\.[0-9]+)?\s*" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div className="my-4 empty:hidden">
        <ErrorNotice error={save.error} />
      </div>
      <Button type="submit" variant="secondary" busy={save.isPending} className="mt-2">
        Save catering service area
      </Button>
    </form>
  );
}

const APIS = { suggestions: "Address search", placeDetails: "Chosen addresses", geocoding: "Addresses at a pin", routes: "Road distances" } as const;
function MapsUsage({ maps }: { maps: NonNullable<z.output<typeof adminDelivery>["maps"]> }) {
  return (
    <section aria-labelledby="maps-title" className="mb-10 rounded-lg border border-line bg-white p-6">
      <h3 id="maps-title" className="text-2xl text-green">Google Maps</h3>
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

type ZoneDraft = Pick<AdminZone, "id" | "name" | "allowedPackaging" | "isActive"> & { maxKm: string; minOrderAmount: string };
const toDraft = ({ id, name, allowedPackaging, isActive, maxKm, minOrderAmount }: AdminZone): ZoneDraft => ({ id, name, allowedPackaging, isActive, maxKm: maxKm?.toString() ?? "", minOrderAmount: minOrderAmount ?? "" });
/** Empty means "not decided", never zero. */
const orNull = (text: string) => text.trim() || null;

function ZonesForm({ zones }: { zones: AdminZone[] }) {
  const [drafts, setDrafts] = useState(zones.map(toDraft));
  const save = useChange(adminDelivery, KEY);
  const update = (index: number, change: Partial<ZoneDraft>) => setDrafts(drafts.map((zone, i) => (i === index ? { ...zone, ...change } : zone)));
  return (
    <form
      aria-labelledby="zones-title"
      className="space-y-8"
      onSubmit={(event) => {
        event.preventDefault();
        const body = drafts.map(({ id, name, allowedPackaging, isActive, ...z }) => ({
          id,
          name,
          allowedPackaging,
          isActive,
          maxKm: orNull(z.maxKm) && Number(z.maxKm),
          minOrderAmount: orNull(z.minOrderAmount),
        }));
        save.mutate({ method: "PUT", path: "/admin/delivery/zones", body: { zones: body } });
      }}
    >
      <div>
        <h3 id="zones-title" className="text-xl text-green">Snacks service area</h3>
        <p className="mt-1 text-muted">How far snacks go, what may be sent there, and the least somebody must order.</p>
      </div>
      {drafts.map((zone, i) => {
        const saved = zones[i]!;
        return (
          <fieldset key={zone.id} className="grid gap-5 rounded-lg border border-line bg-white p-6 sm:grid-cols-2">
            <legend className="px-2 font-display text-2xl text-green">{distance(saved)}</legend>
            <div className="sm:col-span-2">{saved.isPending ? <PendingBadge /> : <span className="text-muted">Orders can be taken</span>}</div>
            <TextField label="Name" required value={zone.name} onChange={(e) => update(i, { name: e.target.value })} />
            <TextField label="Up to how many km" hint={i === drafts.length - 1 ? "Included. Empty: no limit" : "Included. The next zone starts here"} inputMode="decimal" required={i < drafts.length - 1} value={zone.maxKm} onChange={(e) => update(i, { maxKm: e.target.value })} />
            <TextField label="Minimum order, in rupees" hint="0 if there is none. Empty: not decided" inputMode="decimal" value={zone.minOrderAmount} onChange={(e) => update(i, { minOrderAmount: e.target.value })} />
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
        Save snacks service area
      </Button>
    </form>
  );
}

function Pincodes({ pincodes }: { pincodes: { pincode: string; distanceKm: number; note?: string }[] }) {
  const empty = { pincode: "", distanceKm: "", note: "" };
  const [draft, setDraft] = useState(empty);
  const change = useChange(adminDelivery, KEY);
  return (
    <section className="mt-10">
      <h3 className="mb-2 text-2xl text-green">Road distances by PIN code</h3>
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
