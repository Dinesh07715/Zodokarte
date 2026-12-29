"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment, useId, useState } from "react";
import { Button, ErrorNotice, inputClass, TextField } from "@/components/form";
import { request, type RequestError } from "@/lib/browser-api";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { settings, useChange } from "./api";
import { PhotoField } from "./photo-field";
import { PointPicker } from "./point-picker";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { SettingsSkeleton } from "./skeletons";

type Kind = "number" | "text" | "longText" | "window" | "location" | "hours" | "switch" | "logo" | "photo";
interface Setting {
  key: string;
  label: string;
  help: string;
  kind: Kind;
  /** May be cleared again, back to "Pending configuration". */
  optional?: boolean;
}

const GROUPS: { title: string; settings: Setting[] }[] = [
  {
    title: "Needed before online booking can open",
    settings: [
      { key: "catering.maxBookingsPerSlot", label: "Bookings per meal", help: "How many events you can serve in one half of the day. Breakfast and lunch count together, and so do evening tiffin and dinner.", kind: "number", optional: true },
      { key: "catering.maxGuestsPerSlot", label: "Guests per meal", help: "How many guests you can serve in total in one half of the day, counted the same way.", kind: "number", optional: true },
      { key: "payments.cancellationPolicy", label: "Cancellation and refund policy", help: "Customers must accept this text. Each booking keeps the version it was made under.", kind: "longText", optional: true },
      { key: "catering.breakfastWindow", label: "Breakfast (tiffin) delivery time", help: "Customers choose a slot inside it: 7:00 to 8:00, 8:00 to 9:00 or 9:00 to 10:00. Leave both empty if you do not serve breakfast.", kind: "window", optional: true },
      { key: "catering.lunchWindow", label: "Lunch delivery time", help: "Customers choose a slot inside it: 11:30 to 12:00, 12:00 to 12:30 or 12:30 to 1:00. Leave both empty if you do not serve lunch.", kind: "window", optional: true },
      { key: "catering.eveningWindow", label: "Evening tiffin delivery time", help: "Customers choose a slot inside it: 4:00 to 5:00 or 5:00 to 6:00. Leave both empty if you do not serve evening tiffin.", kind: "window", optional: true },
      { key: "catering.dinnerWindow", label: "Dinner delivery time", help: "Customers choose a slot inside it: 6:00 to 7:00 or 7:00 to 8:00. Leave both empty if you do not serve dinner.", kind: "window", optional: true },
    ],
  },
  {
    title: "Booking rules",
    settings: [
      { key: "catering.minGuests", label: "Fewest guests", help: "For any menu.", kind: "number" },
      { key: "catering.maxGuests", label: "Most guests", help: "For one booking. “Guests per meal” above must be at least as high, or large bookings are refused.", kind: "number" },
      { key: "catering.advanceNoticeHours", label: "Notice in hours", help: "Counted to the start of the delivery time.", kind: "number" },
      { key: "catering.bookingHorizonDays", label: "Days the calendar is open ahead", help: "Later dates cannot be booked yet.", kind: "number" },
    ],
  },
  {
    title: "Snack ordering",
    settings: [
      { key: "snacks.cancellationPolicy", label: "Snack cancellation policy", help: "Customers must accept this text. Each order keeps the version it was made under.", kind: "longText", optional: true },
      { key: "business.kitchenLocation", label: "Kitchen location", help: "Where road distances start. Search for it and drag the pin to your gate, or enter latitude and longitude. Never shown to customers.", kind: "location", optional: true },
    ],
  },
  {
    title: "Online payment",
    settings: [
      { key: "payments.onlineEnabled", label: "Let customers pay online", help: "Snack orders and bookings are then paid in full. Without it, you record payments yourself.", kind: "switch" },
      { key: "payments.instructions", label: "How to pay without online payment", help: "Such as your UPI ID or bank details. Shown only to signed-in customers with something to pay, while online payment is off.", kind: "longText", optional: true },
      { key: "payments.holdMinutes", label: "Minutes to pay for snacks", help: "An order that is not paid by then is cancelled and its packs go back on sale.", kind: "number" },
      { key: "payments.reviewBookingsFirst", label: "Look at bookings before payment", help: "Yes: you check each request, then ask for payment. No: customers pay straight away, within the minutes above, and are confirmed.", kind: "switch" },
      { key: "payments.advanceDeadlineHours", label: "Hours to pay for a booking", help: "Counted from when you ask for it. Unpaid bookings are then cancelled and the date is free again. Empty: no limit.", kind: "number", optional: true },
    ],
  },
  {
    title: "Your business",
    settings: [
      { key: "business.name", label: "Business name", help: "At the top and bottom of every page, and in messages.", kind: "text" },
      { key: "business.tagline", label: "One line about you", help: "At the start of the home page and at the bottom of every page.", kind: "text" },
      { key: "business.logoUrl", label: "Logo", help: "Replaces the built-in logo and the name at the top, and the logo at the bottom. Best wide, with a clear background.", kind: "logo", optional: true },
      { key: "business.heroImage", label: "Large photograph on the home page", help: "Your own food. Without one, the page draws a meal on a banana leaf.", kind: "photo", optional: true },
      { key: "business.instagramUrl", label: "Instagram", help: "The full address of your page, starting with https://.", kind: "text", optional: true },
      { key: "catering.startingPrice", label: "“Starting from” price", help: "Rupees per person, as announced on the home page. The price of each menu is set under Menus.", kind: "number" },
    ],
  },
  {
    title: "Contact details",
    settings: [
      { key: "business.phone", label: "Phone", help: "What the Call us buttons dial. With country code, such as +91…", kind: "text", optional: true },
      { key: "business.whatsapp", label: "WhatsApp", help: "Where the WhatsApp buttons lead. With country code, such as +91…", kind: "text", optional: true },
      { key: "business.hours", label: "Business hours", help: "When someone answers the phone. Leave a day empty if you are closed. Callbacks can be asked for only within these hours.", kind: "hours", optional: true },
      { key: "business.email", label: "Email", help: "Shown on the contact page.", kind: "text", optional: true },
      { key: "business.address", label: "Address", help: "Shown on the contact page.", kind: "text", optional: true },
    ],
  },
  {
    title: "Legal texts",
    settings: [
      { key: "legal.privacyPolicy", label: "Privacy policy", help: "Your approved text. An empty line starts a paragraph, and “## ” a heading.", kind: "longText", optional: true },
      { key: "legal.terms", label: "Terms and conditions", help: "Your approved text, written the same way.", kind: "longText", optional: true },
    ],
  },
  {
    title: "Alerts for you",
    settings: [
      { key: "notifications.staffEmail", label: "Email for alerts", help: "Told about new bookings, orders and callback requests, once email is connected (see Messages).", kind: "text", optional: true },
      { key: "notifications.staffWhatsapp", label: "WhatsApp for alerts", help: "The same by WhatsApp or SMS. With country code, such as +91…", kind: "text", optional: true },
    ],
  },
  {
    title: "Callback requests",
    settings: [
      { key: "callbacks.enabled", label: "Take callback requests", help: "Shows “Request a callback” on the website. Your staff make the calls.", kind: "switch" },
      { key: "callbacks.daysAhead", label: "Days ahead", help: "How far ahead a customer can ask to be called.", kind: "number" },
    ],
  },
];
const LABELS = new Map([
  ...GROUPS.flatMap((g) => g.settings).map((s) => [s.key, s.label] as const),
  ["publishedProduct", "At least one published product (see Products)"],
  ["deliveryCharges", "The delivery charges for snacks, and the minimum order of at least one distance (see Delivery)"],
  ["roadDistances", "Road distances: enter PIN codes (see Delivery), or have a maps provider connected"],
  ["customerSignIn", "A way for customers to sign in: Google, WhatsApp or an SMS provider (connected by your developer)"],
]);

const KEY = ["admin", "settings"];
/** Server messages name settings by key; people know them by label. */
const readable = (text: string) => [...LABELS].reduce((result, [key, label]) => result.replaceAll(key, label), text);

export function SettingsPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(settings, "GET", "/admin/settings") });
  if (!query.data) {
    return (
      <>
        <AdminTitle title="Settings" />
        <LoadState query={query} label="settings">
          <SettingsSkeleton />
        </LoadState>
      </>
    );
  }
  const { values, ...open } = query.data;
  return (
    <>
      <AdminTitle title="Settings">
        <p>Changes show on the website at once.</p>
      </AdminTitle>
      <div className="grid gap-6 lg:grid-cols-2">
        <OpenSwitch name="Online booking" settingKey="catering.onlineBookingEnabled" isOpen={open.isBookingOpen} missing={open.missingForBooking} />
        <OpenSwitch name="Snack ordering" settingKey="snacks.onlineOrderingEnabled" isOpen={open.isOrderingOpen} missing={open.missingForOrdering} />
      </div>
      {/* A setting this API does not know could not be saved. */}
      {GROUPS.map((group) => (
        <section key={group.title} className="mt-12">
          <h2 className="mb-2 text-2xl text-green">{group.title}</h2>
          {group.settings.filter(({ key }) => key in values).map((setting) => (
            <SettingRow key={`${setting.key} ${JSON.stringify(values[setting.key])}`} setting={setting} value={values[setting.key]} />
          ))}
        </section>
      ))}
    </>
  );
}

/** The logo and the large photograph, also among the other photos. */
export function PhotoSettings() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(settings, "GET", "/admin/settings") });
  const values = query.data?.values;
  return (
    <>
      <LoadState query={query} label="photos">
        <SimpleRowsSkeleton count={2} />
      </LoadState>
      {values && GROUPS.flatMap((group) => group.settings).filter(({ kind }) => kind === "photo" || kind === "logo").map((setting) => <SettingRow key={`${setting.key} ${JSON.stringify(values[setting.key])}`} setting={setting} value={values[setting.key]} />)}
    </>
  );
}

function useSave() {
  const change = useChange(settings, KEY);
  const details = (change.error as RequestError | null)?.details?.flatMap((d) => d.messages) ?? [];
  return { save: (values: object) => change.mutate({ method: "PATCH", path: "/admin/settings", body: { values } }), isPending: change.isPending, error: change.error, problem: details.length ? readable(details.join(" ")) : null };
}

function Problem({ error, problem }: { error: unknown; problem: string | null }) {
  if (!problem) return <ErrorNotice error={error} />;
  return <p role="alert" className="font-medium text-terracotta">Not saved. {problem}</p>;
}

function OpenSwitch({ name, settingKey, isOpen, missing }: { name: string; settingKey: string; isOpen: boolean; missing: string[] }) {
  const { save, isPending, ...failure } = useSave();
  return (
    <section className="space-y-4 rounded-lg bg-sand p-6">
      <h2 className="text-2xl text-green">{name} is {isOpen ? "open" : "closed"}</h2>
      {missing.length > 0 && (
        <div>
          <p>Before it can open, please decide:</p>
          <ul className="mt-1 list-disc pl-5 marker:text-terracotta">
            {missing.map((key) => (
              <li key={key}>{key === "catering.lunchWindow" ? "A delivery time for at least one meal" : LABELS.get(key)}</li>
            ))}
          </ul>
        </div>
      )}
      <Button variant={isOpen ? "danger" : "primary"} disabled={!isOpen && missing.length > 0} busy={isPending} onClick={() => save({ [settingKey]: !isOpen })}>
        {isOpen ? "Close" : "Open"} {name.toLowerCase()}
      </Button>
      <Problem {...failure} />
    </section>
  );
}

type Draft = string[];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const toDraft = (kind: Kind, value: unknown): Draft => {
  if (kind === "window") return value ? [(value as { start: string }).start, (value as { end: string }).end] : ["", ""];
  if (kind === "location") return value ? [String((value as { latitude: number }).latitude), String((value as { longitude: number }).longitude)] : ["", ""];
  if (kind === "photo") return value ? [(value as { url: string }).url, (value as { alt: string }).alt] : ["", ""];
  // Start and end of each day, Monday first.
  if (kind === "hours") return DAYS.flatMap((_, i) => toDraft("window", (value as unknown[] | null)?.[i]));
  return [value === null || value === undefined ? "" : String(value as string | number), ""];
};
/** Empty means "not decided", never zero. */
const fromDraft = (kind: Kind, draft: Draft): unknown => {
  const [a = "", b = ""] = draft;
  if (kind === "hours") return draft.some(Boolean) ? DAYS.map((_, i) => fromDraft("window", draft.slice(i * 2, i * 2 + 2))) : null;
  if (kind === "switch") return a === "true";
  if (kind === "window") return a || b ? { start: a, end: b } : null;
  // A half-filled pair must be refused, not read as 0.
  if (kind === "location") return a.trim() || b.trim() ? { latitude: a.trim() ? Number(a) : null, longitude: b.trim() ? Number(b) : null } : null;
  if (kind === "photo") return a ? { url: a, alt: b } : null;
  if (!a.trim()) return null;
  return kind === "number" ? Number(a) : a.trim();
};

function SettingRow({ setting, value }: { setting: Setting; value: unknown }) {
  const { key, label, help, kind, optional } = setting;
  const id = useId();
  const saved = toDraft(kind, value);
  const [draft, setDraft] = useState(saved);
  const { save, isPending, ...failure } = useSave();
  const isChanged = draft.join("|") !== saved.join("|");
  const first = { id, value: draft[0], "aria-describedby": `${id}-help`, className: inputClass, onChange: (e: { target: { value: string } }) => setDraft([e.target.value, draft[1] ?? ""]) };
  const second = { value: draft[1], className: inputClass, onChange: (e: { target: { value: string } }) => setDraft([draft[0] ?? "", e.target.value]) };
  return (
    <form
      className="grid gap-x-8 gap-y-3 border-t border-line py-5 md:grid-cols-[1fr_1.2fr]"
      onSubmit={(event) => {
        event.preventDefault();
        save({ [key]: fromDraft(kind, draft) });
      }}
    >
      <div>
        <label htmlFor={["hours", "logo", "photo"].includes(kind) ? undefined : id} className="mr-3 text-lg font-medium">
          {label}
        </label>
        {(value === null || value === undefined) && <PendingBadge />}
        <p id={`${id}-help`} className="text-muted">
          {help}
        </p>
      </div>
      <div className="space-y-3">
        <div className="flex gap-3">
          {kind === "longText" && <textarea rows={6} {...first} />}
          {kind === "text" && <input required={!optional} {...first} />}
          {(kind === "logo" || kind === "photo") && (
            <div id={id} role="group" aria-label={label} className="w-full space-y-4">
              <PhotoField label={label} folder="site" value={draft[0] ?? ""} onChange={(url) => setDraft((now) => now.with(0, url))} />
              {kind === "photo" && draft[0] && <TextField label="What the photograph shows" hint="Read out to people who cannot see it" required maxLength={500} value={draft[1]} onChange={(e) => setDraft(draft.with(1, e.target.value))} />}
            </div>
          )}
          {kind === "number" && <input inputMode="numeric" required={!optional} {...first} />}
          {kind === "window" && (
            <>
              <input type="time" {...first} />
              <input type="time" aria-label={`${label}, until`} {...second} />
            </>
          )}
          {kind === "switch" && (
            <select {...first}>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          )}
          {kind === "hours" && (
            <div id={id} role="group" aria-label={label} aria-describedby={`${id}-help`} className="grid w-full grid-cols-[auto_1fr_1fr] items-center gap-x-3 gap-y-2">
              {DAYS.map((day, i) => (
                <Fragment key={day}>
                  <span>{day}</span>
                  {["from", "until"].map((edge, j) => (
                    <input key={edge} type="time" aria-label={`${day}, ${edge}`} className={inputClass} value={draft[i * 2 + j]} onChange={(e) => setDraft(draft.with(i * 2 + j, e.target.value))} />
                  ))}
                </Fragment>
              ))}
            </div>
          )}
          {kind === "location" && (
            <>
              <input inputMode="decimal" placeholder="Latitude" {...first} />
              <input inputMode="decimal" placeholder="Longitude" aria-label={`${label}, longitude`} {...second} />
            </>
          )}
        </div>
        {kind === "location" && <PointPicker point={fromDraft(kind, draft)} onChange={({ latitude, longitude }) => setDraft([String(latitude), String(longitude)])} />}
        {isChanged && (
          <Button type="submit" aria-label={`Save ${label}`} busy={isPending}>
            Save
          </Button>
        )}
        <Problem {...failure} />
      </div>
    </form>
  );
}
