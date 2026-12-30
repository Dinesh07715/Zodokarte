"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, Checkbox, ErrorNotice, TextArea, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { allEvents, eventPhoto, EVENTS, slugOf, suitsByCategory, type CateredEvent } from "@/features/catering/events";
import { savedEvents, type SavedEvent } from "@/features/settings/schemas";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { menuList } from "./api";
import { ConfirmDelete } from "./delete-button";
import { PhotoField } from "./photo-field";
import { useDraft } from "./use-draft";
import { TOO_OLD, useSetting } from "./use-setting";

type Setting = ReturnType<typeof useSetting<typeof savedEvents>>;
const PHOTOS = "website.categoryPhotos";
const photosOf = (setting: Setting) => (setting.values?.[PHOTOS] ?? {}) as Record<string, string>;
const isBuiltIn = (event: CateredEvent) => EVENTS.some(({ slug }) => slug === event.slug);

const useMenus = () => useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus") });

export function EventsPage() {
  const setting = useSetting("catering.events", savedEvents);
  const menus = useMenus();
  const menusOf = (event: CateredEvent) => (menus.data ?? []).filter((menu) => event.menus.includes(menu.slug) || suitsByCategory(event, menu.category)).map(({ name, isActive }) => (isActive ? name : `${name} (hidden)`));
  const place = useDraft<{ open: string | null }>("events-open", { open: null });
  const { open } = place.draft;
  const setOpen = (slug: string | null) => place.setDraft({ open: slug });
  const events = setting.value && allEvents(setting.value).filter(({ isDeleted }) => !isDeleted);
  const remove = ({ slug, name }: CateredEvent) => {
    const others = (setting.value ?? []).filter((one) => one.slug !== slug);
    const { [slug]: photo, ...otherPhotos } = photosOf(setting);
    // The website knows some by itself, so it has to remember that these are not wanted.
    const gone: SavedEvent = { slug, name, text: "", menus: [], minGuests: null, isActive: false, isDeleted: true };
    setting.save(EVENTS.some((one) => one.slug === slug) ? [...others, gone] : others, { onSuccess: () => setOpen(null), others: photo ? { [PHOTOS]: otherPhotos } : {} });
  };
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 mb-8">
        <AdminTitle title="Types of events">
          <p>Such as Weddings or Birthday parties. Customers see them under Events on the home page, and choose a menu from there.</p>
        </AdminTitle>
        {events && open !== "new" && <Button onClick={() => setOpen("new")}>Add event</Button>}
      </div>
      <LoadState query={setting.query} label="events">
        <SimpleRowsSkeleton count={6} withButton />
      </LoadState>
      {setting.query.data && !events && <p className="text-lg">{TOO_OLD}</p>}
      {events && open === "new" && (
        <div className="mb-8 rounded-lg bg-sand p-6">
          <h2 className="mb-4 text-2xl text-green">New event</h2>
          <EventForm events={events} setting={setting} onClose={() => setOpen(null)} />
        </div>
      )}
      <ul className="divide-y divide-line">
        {events?.map((event) => {
          const photo = eventPhoto(event, photosOf(setting));
          return (
            <li key={event.slug} className="py-4">
              {open === event.slug ? (
                <EventForm event={event} events={events} setting={setting} onClose={() => setOpen(null)} />
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  {photo && <Image src={photo.src} alt="" width={96} height={72} className="h-18 w-24 rounded-md object-cover" />}
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-lg font-medium">{event.name}</p>
                    {event.text && <p>{event.text}</p>}
                    {menus.data && <p>{menusOf(event).length > 0 ? `Menus: ${menusOf(event).join(", ")}` : "No menus yet"}</p>}
                    <p className="text-muted">
                      {event.minGuests ? `${event.minGuests} guests or more` : "The minimum of each menu counts"}
                      {event.isActive === false && <strong className="font-semibold text-terracotta">. Hidden</strong>}
                    </p>
                  </div>
                  <ButtonLink href={`/admin/menus/new?event=${encodeURIComponent(event.slug)}`} variant="secondary">
                    Add menu<span className="sr-only"> for {event.name}</span>
                  </ButtonLink>
                  <Button variant="secondary" aria-label={`Change ${event.name}`} onClick={() => setOpen(event.slug)}>
                    Change
                  </Button>
                  <ConfirmDelete name={event.name} busy={setting.isSaving} error={setting.error} onConfirm={() => remove(event)}>
                    Its menus stay.
                  </ConfirmDelete>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EventForm({ event, events, setting, onClose }: { event?: CateredEvent; events: CateredEvent[]; setting: Setting; onClose: () => void }) {
  const menus = useMenus();
  const photos = photosOf(setting);
  const { draft, setDraft, forget, notice } = useDraft(`event-${event?.slug ?? "new"}`, {
    name: event?.name ?? "",
    text: event?.text ?? "",
    minGuests: event?.minGuests?.toString() ?? "",
    menus: event?.menus ?? [],
    photo: (event && photos[event.slug]) ?? "",
    isActive: event?.isActive ?? true,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    forget();
    onClose();
  };
  const saved = setting.value ?? [];
  const save = () => {
    const slug = event?.slug ?? slugOf(draft.name);
    const name = draft.name.trim().toLowerCase();
    if (events.some((one) => one !== event && (one.slug === slug || one.name.trim().toLowerCase() === name))) return setProblem("There is already an event with this name. Change that one, or choose another name.");
    setProblem(null);
    // Menus deleted since then are left out.
    const known = menus.data ? draft.menus.filter((menu) => menus.data.some((one) => one.slug === menu)) : draft.menus;
    const changed: SavedEvent = { slug, name: draft.name.trim(), text: draft.text.trim(), menus: known, minGuests: draft.minGuests ? Number(draft.minGuests) : null, isActive: draft.isActive };
    const list = saved.some((one) => one.slug === slug) ? saved.map((one) => (one.slug === slug ? changed : one)) : [...saved, changed];
    const { [slug]: before = "", ...otherPhotos } = photos;
    setting.save(list, { onSuccess: close, others: draft.photo === before ? {} : { [PHOTOS]: draft.photo ? { ...otherPhotos, [slug]: draft.photo } : otherPhotos } });
  };
  return (
    <form
      aria-label={event ? `Change ${event.name}` : "New event"}
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {notice}
      <TextField label="Name" hint="Such as Retirement party" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <TextArea label="One line about it (optional)" rows={2} maxLength={300} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
      <TextField className="max-w-sm" label="Fewest guests (optional)" hint="Such as 50. For this event the number of guests then starts at 50. Empty: only the minimum of each menu counts." inputMode="numeric" pattern="[1-9][0-9]{0,4}" title="A number of guests, such as 50" value={draft.minGuests} onChange={(e) => setDraft({ ...draft, minGuests: e.target.value.trim() })} />
      <PhotoField label="Photograph (optional)" folder="site" value={draft.photo} onChange={(photo) => setDraft((now) => ({ ...now, photo }))} />
      <fieldset>
        <legend className="font-medium">Menus for this event</legend>
        <p className="text-muted">Customers see these when they press See menus. Menus in a menu category of the same name are always shown.</p>
        <LoadState query={menus} label="menus">
          <SimpleRowsSkeleton count={2} />
        </LoadState>
        <div className="grid gap-x-8 sm:grid-cols-2">
          {menus.data?.map((menu) => (
            <Checkbox
              key={menu.slug}
              label={menu.isActive ? menu.name : `${menu.name} (hidden)`}
              checked={draft.menus.includes(menu.slug)}
              onChange={(e) => setDraft({ ...draft, menus: e.target.checked ? [...draft.menus, menu.slug] : draft.menus.filter((slug) => slug !== menu.slug) })}
            />
          ))}
        </div>
      </fieldset>
      <Checkbox label="Shown on the website" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={setting.isSaving}>
          {event ? "Save event" : "Add event"}
        </Button>
        <Button variant="secondary" onClick={close}>
          Close
        </Button>
        {event && isBuiltIn(event) && event.isActive !== false && <TextLink href={`/categories/${event.slug}`}>See it on the site</TextLink>}
      </div>
      {problem && <p role="alert" className="font-medium text-terracotta">{problem}</p>}
      <ErrorNotice error={setting.error} />
    </form>
  );
}
