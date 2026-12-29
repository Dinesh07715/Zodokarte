"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Select, TextField } from "@/components/form";
import { request } from "@/lib/browser-api";
import { kitchenDay, longDate, shortDate } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { dailyMenus, requestChange, useMayChange, type DailyMenu } from "./api";
import { useDraft } from "./use-draft";
import { useSetting } from "./use-setting";
import { DishPicker } from "./dish-picker";
import { useDishes } from "./dishes-page";
import { LoadState } from "@/components/loading";
import { DailyMenuSkeleton, DishesSkeleton } from "./skeletons";

const DAYS_BACK = 7;
const DAYS_AHEAD = 21;
const KEY = ["admin", "daily-menus"];

export function DailyMenuPage() {
  // Days gone by are loaded too, so that their menus can be used again.
  const query = useQuery({ queryKey: KEY, queryFn: () => request(dailyMenus, "GET", `/admin/daily-menus?from=${kitchenDay(-DAYS_BACK)}&days=${DAYS_BACK + DAYS_AHEAD}`) });
  const mayChange = useMayChange();
  const [chosen, setChosen] = useState<string | null>(null);
  if (!query.data) {
    return (
      <>
        <AdminTitle title="Daily menu" />
        <LoadState query={query} label="the daily menu">
          <DailyMenuSkeleton />
        </LoadState>
      </>
    );
  }
  const { today, menus } = query.data;
  const day = chosen ?? today;
  const menu = menus.find((m) => m.date === day);
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(Date.parse(today) + i * 86_400_000).toISOString().slice(0, 10));
  return (
    <>
      <AdminTitle title="Daily menu">
        <p>What the kitchen cooks each day. A published day appears under “Today’s menu” when it comes.</p>
      </AdminTitle>
      {mayChange && <WebsiteSwitch />}
      <ul aria-label="Days" className="-mx-1 mb-10 flex gap-2 overflow-x-auto px-1 py-1">
        {days.map((date) => {
          const planned = menus.find((m) => m.date === date);
          return (
            <li key={date} className="shrink-0">
              <button type="button" aria-pressed={date === day} onClick={() => setChosen(date)} className="w-32 rounded-md border border-line bg-white px-3 py-2 text-left whitespace-nowrap hover:border-green aria-pressed:border-green aria-pressed:bg-green aria-pressed:text-white">
                <span className="block font-semibold">{date === today ? "Today" : shortDate(date)}</span>
                <span className="block text-sm">{planned ? (planned.isPublished ? "Published" : "Draft") : "No menu"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!mayChange && <DayView date={day} menu={menu} />}
      {mayChange && <DayEditor key={`${day} ${JSON.stringify(menu)}`} date={day} menu={menu} others={menus.filter((m) => m.date !== day && m.items.length > 0)} />}
    </>
  );
}

/** The owner decides whether customers see today's menu at all. */
function WebsiteSwitch() {
  const { value, isSaving, error, save } = useSetting("website.showTodaysMenu", z.boolean());
  if (value === undefined) return null;
  return (
    <section aria-label="Today’s menu on the website" className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-sand p-6">
      <p className="min-w-0 flex-1 basis-72 text-lg">
        Today’s menu is <strong className="font-semibold">{value ? "on" : "off"}</strong>. {value ? "Customers see it on the home page and in the menu at the top." : "Customers do not see it anywhere on the website."}
      </p>
      <Button variant={value ? "danger" : "primary"} busy={isSaving} onClick={() => save(!value)}>
        {value ? "Switch it off" : "Switch it on"}
      </Button>
      <ErrorNotice error={error} />
    </section>
  );
}

/** For staff, who change nothing. */
function DayView({ date, menu }: { date: string; menu?: DailyMenu }) {
  return (
    <section>
      <h2 className="mb-4 text-2xl text-green">
        {longDate(date)}: {menu ? (menu.isPublished ? "published" : "draft") : "no menu yet"}
      </h2>
      {menu?.note && <p className="mb-4">{menu.note}</p>}
      <dl className="grid max-w-2xl grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-lg">
        {[...Map.groupBy(menu?.items ?? [], ({ course }) => course)].map(([course, items]) => (
          <div key={course} className="contents">
            <dt className="text-muted">{course}</dt>
            <dd>{items.map(({ name, isAvailable }) => (isAvailable ? name : `${name} (sold out)`)).join(", ")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type Draft = { note: string; items: { dishId: string; isAvailable: boolean }[] };
const toDraft = (menu?: DailyMenu): Draft => ({ note: menu?.note ?? "", items: menu?.items.map(({ dishId, isAvailable }) => ({ dishId, isAvailable })) ?? [] });

function DayEditor({ date, menu, others }: { date: string; menu?: DailyMenu; others: DailyMenu[] }) {
  const queryClient = useQueryClient();
  const dishes = useDishes();
  const { draft, setDraft, forget, notice } = useDraft<Draft>(`day-${date}`, toDraft(menu));
  const path = `/admin/daily-menus/${date}` as const;
  const onSuccess = () => {
    forget();
    return queryClient.invalidateQueries({ queryKey: KEY });
  };
  const save = useMutation({ mutationFn: (isPublished: boolean) => requestChange(dailyMenus.shape.menus.element, "PUT", path, { ...draft, isPublished }), onSuccess });
  const remove = useMutation({ mutationFn: () => requestChange(z.null(), "DELETE", path), onSuccess });
  const isBusy = save.isPending || remove.isPending;
  const isChanged = JSON.stringify(draft) !== JSON.stringify(toDraft(menu));

  if (!dishes.data) {
    return (
      <LoadState query={dishes} label="dishes">
        <DishesSkeleton />
      </LoadState>
    );
  }
  const choosable = dishes.data.filter((dish) => dish.isActive);
  const nameOf = new Map(dishes.data.map((dish) => [dish.id, dish.name]));
  // Dishes hidden since then cannot be served again.
  const usable = (items: Draft["items"]) => items.filter((item) => choosable.some((dish) => dish.id === item.dishId));
  return (
    <section>
      {notice}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-2xl text-green">
          {longDate(date)}: {menu ? (menu.isPublished ? "published" : "draft") : "no menu yet"}
        </h2>
        {others.length > 0 && (
          <Select label="Start from the menu of" value="" onChange={(e) => setDraft({ ...draft, items: usable(toDraft(others.find((m) => m.date === e.target.value)).items).map((item) => ({ ...item, isAvailable: true })) })}>
            <option value="">Choose a day…</option>
            {others.map((m) => (
              <option key={m.date} value={m.date}>
                {longDate(m.date)}
              </option>
            ))}
          </Select>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <DishPicker
          dishes={choosable}
          chosen={draft.items.map((item) => item.dishId)}
          onChange={(ids) => setDraft({ ...draft, items: ids.map((dishId) => draft.items.find((item) => item.dishId === dishId) ?? { dishId, isAvailable: true }) })}
        />
        <div className="self-start rounded-lg bg-sand p-6 lg:sticky lg:top-24">
          <h3 className="text-xl text-green">On the menu</h3>
          {draft.items.length === 0 ? (
            <p className="mt-2">Tick the dishes for this day.</p>
          ) : (
            <>
              <p className="mt-1 text-muted">Untick a dish once it has run out.</p>
              {draft.items.map(({ dishId, isAvailable }) => (
                <Checkbox
                  key={dishId}
                  label={isAvailable ? `${nameOf.get(dishId)} available` : `${nameOf.get(dishId)} sold out`}
                  checked={isAvailable}
                  onChange={(e) => setDraft({ ...draft, items: draft.items.map((item) => (item.dishId === dishId ? { dishId, isAvailable: e.target.checked } : item)) })}
                />
              ))}
            </>
          )}
          <div className="mt-4 space-y-3">
            <TextField label="Note for customers (optional)" maxLength={300} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            <Button className="w-full" disabled={draft.items.length === 0 || (menu?.isPublished && !isChanged)} busy={isBusy} onClick={() => save.mutate(true)}>
              {menu?.isPublished ? "Save changes" : "Publish"}
            </Button>
            <Button className="w-full" variant="secondary" disabled={!menu?.isPublished && !isChanged} busy={isBusy} onClick={() => save.mutate(false)}>
              {menu?.isPublished ? "Take back to draft" : "Save draft"}
            </Button>
            {menu && (
              <Button className="w-full" variant="danger" busy={isBusy} onClick={() => remove.mutate()}>
                Delete this day’s menu
              </Button>
            )}
            <ErrorNotice error={save.error ?? remove.error} />
          </div>
        </div>
      </div>
    </section>
  );
}
