"use client";

import { Checkbox } from "@/components/form";
import { allEvents, suitsByCategory, type CateredEvent } from "@/features/catering/events";
import { savedEvents, type SavedEvent } from "@/features/settings/schemas";
import { request } from "@/lib/browser-api";
import { requestChange, settings } from "./api";
import { useSetting } from "./use-setting";

const KEY = "catering.events";
const wanted = (saved: SavedEvent[]) => allEvents(saved).filter(({ isDeleted }) => !isDeleted);

/** Under which events a menu is shown. `chosen`: null until something is ticked, then what is saved counts. */
export function EventsField({ menu, category, chosen, onChange }: { /** Its slug, once it has one. */ menu?: string; category: string | undefined; chosen: string[] | null; onChange: (chosen: string[]) => void }) {
  const { value } = useSetting(KEY, savedEvents);
  if (!value) return null;
  const events = wanted(value);
  const ticked = chosen ?? events.filter(({ menus }) => menu && menus.includes(menu)).map(({ slug }) => slug);
  const label = ({ name, isActive }: CateredEvent) => (isActive === false ? `${name} (hidden)` : name);
  return (
    <fieldset className="sm:col-span-2">
      <legend className="font-medium">Events</legend>
      <div className="grid gap-x-8 sm:grid-cols-2">
        {events.map((event) =>
          suitsByCategory(event, category) ? (
            <Checkbox key={event.slug} label={`${label(event)}, by its category`} checked disabled readOnly />
          ) : (
            <Checkbox key={event.slug} label={label(event)} checked={ticked.includes(event.slug)} onChange={(e) => onChange(e.target.checked ? [...ticked, event.slug] : ticked.filter((slug) => slug !== event.slug))} />
          ),
        )}
      </div>
      <p className="text-muted">The menu is always shown under Catering. Tick the events that should show it too.</p>
    </fieldset>
  );
}

/** The menus of all events are one setting, so it is read just before it is changed. */
export async function saveMenuEvents(menu: string, chosen: string[]): Promise<void> {
  const { values } = await request(settings, "GET", "/admin/settings");
  const saved = savedEvents.parse(values[KEY]);
  const changed = wanted(saved)
    .filter(({ slug, menus }) => menus.includes(menu) !== chosen.includes(slug))
    .map(({ slug, name, text, menus, minGuests = null, isActive = true }): SavedEvent => ({ slug, name, text, menus: chosen.includes(slug) ? [...menus, menu] : menus.filter((one) => one !== menu), minGuests, isActive }));
  if (changed.length === 0) return;
  const list = [...saved.map((event) => changed.find(({ slug }) => slug === event.slug) ?? event), ...changed.filter(({ slug }) => !saved.some((event) => event.slug === slug))];
  await requestChange(settings, "PATCH", "/admin/settings", { values: { [KEY]: list } });
}
