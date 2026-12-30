"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useState, type SetStateAction } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, Checkbox, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { SLOT_NAMES, SLOTS } from "@/features/booking/api";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { adminDishes, adminMenu, groups, menuList, requestChange, useChange, type AdminDish, type AdminMenu } from "./api";
import { MenuCategories } from "./categories-page";
import { CategoryField, useGroups, useMenuCategoryChoice } from "./category-field";
import { ConfirmDelete, DeleteButton } from "./delete-button";
import { DishPicker, type PickableDish } from "./dish-picker";
import { DISHES_KEY, useDishes } from "./dishes-page";
import { EventsField, saveMenuEvents } from "./menu-events";
import { FreshForm, useFreshAfter } from "./fresh-form";
import { useDraft } from "./use-draft";
import { useSetting } from "./use-setting";
import { PhotoField } from "./photo-field";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { EditorSkeleton } from "./skeletons";

type Meal = (typeof SLOTS)[number];
const NO_CATEGORY = "No category";
const MENU_DELETED = "Bookings already made stay, with their dishes and price.";

export function MenusPage() {
  const query = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus"), refetchOnMount: "always" });
  const byCategory = [...Map.groupBy(query.data ?? [], (menu) => menu.category ?? NO_CATEGORY)].sort(([a], [b]) => Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY));
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 max-sm:mb-8">
        <AdminTitle title="Menus">
          <p>Your set menus and their prices. Changes show on the website at once; bookings already made keep their price.</p>
          <p>Customers do not see a hidden menu. Press Show to put it on the website.</p>
          <TextLink href="#dish-categories">Go to dish categories</TextLink>
        </AdminTitle>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/admin/menus/new?meal=breakfast" variant="secondary">Add breakfast menu</ButtonLink>
          <ButtonLink href="/admin/menus/new">Add menu</ButtonLink>
        </div>
      </div>
      <LoadState query={query} label="menus">
        <SimpleRowsSkeleton />
      </LoadState>
      {byCategory.map(([category, menus]) => (
        <section key={category} className="mb-10">
          {byCategory.length > 1 && <h2 className="mb-1 text-2xl text-green">{category}</h2>}
          <ul className="divide-y divide-line">
            {menus.map((menu) => (
              <li key={menu.slug} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
                <div>
                  <Link href={`/admin/menus/${menu.slug}`} className="text-lg font-semibold text-green hover:underline">
                    {menu.name}
                  </Link>
                  <p>
                    {rupees(menu.pricePerPerson)} per person, {menu.dishCount} {menu.dishCount === 1 ? "dish" : "dishes"}
                  </p>
                </div>
                <span className={`ml-auto ${menu.isActive ? "text-muted" : "font-semibold text-terracotta"}`}>{menu.isActive ? "On the website" : "Hidden"}</span>
                <VisibilityButton menu={menu} />
                <DeleteButton name={menu.name} path={`/admin/menus/${encodeURIComponent(menu.slug)}`}>{MENU_DELETED}</DeleteButton>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <MenuCategories />
    </div>
  );
}

function VisibilityButton({ menu }: { menu: z.output<typeof menuList>[number] }) {
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: () => requestChange(adminMenu, "PATCH", `/admin/menus/${encodeURIComponent(menu.slug)}/status`, { isActive: !menu.isActive }),
    onSettled: () => client.invalidateQueries({ queryKey: ["admin"] }),
  });
  if (!menu.isActive && menu.dishCount === 0) return <p className="text-muted">Add dishes to show it</p>;
  const label = menu.isActive ? "Hide" : "Show";
  return (
    <>
      <Button variant={menu.isActive ? "secondary" : "primary"} busy={change.isPending} aria-label={`${label} ${menu.name}`} onClick={() => change.mutate()}>
        {label}
      </Button>
      {change.error && (
        <div className="order-last w-full">
          <ErrorNotice error={change.error} />
        </div>
      )}
    </>
  );
}

/** Everything a menu needs, on one page. */
export const NewMenuPage = () => <FreshForm form={NewMenu} />;

function NewMenu({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const category = useMenuCategoryChoice();
  const params = useSearchParams();
  const isBreakfast = params.get("meal") === "breakfast";
  /** Pressed "Add menu" beside an event. */
  const forEvent = params.get("event");
  const { draft: kept, setDraft: keep, forget, notice } = useDraft(forEvent ? `menu-new-${forEvent}` : isBreakfast ? "menu-new-breakfast" : "menu-new", {
    details: { name: "", category: "", pricePerPerson: "", minGuests: "", description: "", imageUrl: "" },
    chosen: [] as string[],
    /** Missing in a draft from before it could be chosen here. */
    meals: (isBreakfast ? ["BREAKFAST"] : [...SLOTS]) as Meal[] | undefined,
    events: forEvent ? [forEvent] : ([] as string[]),
    /** Made, though a later step may have failed. Sent again it would be a second menu. */
    made: null as string | null,
  });
  const { details: draft, made, meals = [...SLOTS], events = [] } = kept;
  const dishes = useDishes();
  // A dish may have been deleted since it was ticked.
  const chosen = dishes.data ? kept.chosen.filter((id) => dishes.data.some((dish) => dish.id === id)) : kept.chosen;
  const setDraft = (next: SetStateAction<typeof draft>) => keep((now) => ({ ...now, details: typeof next === "function" ? next(now.details) : next }));
  const setChosen = (next: string[]) => keep((now) => ({ ...now, chosen: next }));
  const [isAsked, setIsAsked] = useState(false);
  const create = useMutation({
    mutationFn: async (isShown: boolean) => {
      let slug = made;
      if (!slug) {
        const { category: choice, ...details } = draft;
        const body = { ...details, meals, minGuests: Number(draft.minGuests), categoryId: await category.save(choice), maxGuests: null, isFeatured: false, sortOrder: 0, imageUrl: draft.imageUrl || null, ...(draft.imageUrl && { imageAlt: draft.name }) };
        ({ slug } = await requestChange(adminMenu, "POST", "/admin/menus", body));
        const done = slug;
        keep((now) => ({ ...now, made: done }));
      }
      const path = `/admin/menus/${encodeURIComponent(slug)}` as const;
      await requestChange(adminMenu, "PUT", `${path}/dishes`, { dishIds: chosen });
      await saveMenuEvents(slug, events);
      if (isShown) await requestChange(adminMenu, "PATCH", `${path}/status`, { isActive: true });
      return slug;
    },
    onSuccess: (slug) => {
      forget();
      router.push(`/admin/menus/${slug}`);
    },
  });
  useFreshAfter(create.isSuccess, onLeave);
  return (
    <div className="max-w-3xl">
      <AdminTitle title={isBreakfast ? "Add breakfast menu" : "Add menu"} />
      {notice}
      <form
        aria-label="Add menu"
        className="space-y-10"
        onSubmit={(event) => {
          event.preventDefault();
          setIsAsked(true);
          const { value } = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          if (chosen.length > 0) create.mutate(value !== "hidden");
        }}
      >
        <fieldset disabled={!!made} className="grid items-start gap-5 sm:grid-cols-2">
          <legend className="mb-4 font-display text-2xl text-green">1. About the menu</legend>
          <TextField label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <CategoryField choice={category} value={draft.category} onChange={(value) => setDraft({ ...draft, category: value })} />
          <TextField label="Price per person, in rupees" inputMode="decimal" required value={draft.pricePerPerson} onChange={(e) => setDraft({ ...draft, pricePerPerson: e.target.value })} />
          <TextField label="Fewest guests" inputMode="numeric" pattern="[0-9]+" required value={draft.minGuests} onChange={(e) => setDraft({ ...draft, minGuests: e.target.value })} />
          <MealsField meals={meals} onChange={(next) => keep((now) => ({ ...now, meals: next }))} />
          <EventsField category={category.nameOf(draft.category)} chosen={events} onChange={(next) => keep((now) => ({ ...now, events: next }))} />
          <TextArea className="sm:col-span-2" label="Description (optional)" rows={2} maxLength={1000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          <div className="sm:col-span-2">
            <PhotoField label="Photograph (optional)" folder="menus" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
          </div>
        </fieldset>
        <section>
          <h2 className="mb-4 text-2xl text-green">2. Dishes, {chosen.length} chosen</h2>
          <MenuDishes chosen={chosen} onChange={setChosen} />
        </section>
        <div className="space-y-4 rounded-lg bg-sand p-6">
          {isAsked && chosen.length === 0 && (
            <p role="alert" className="font-medium text-terracotta">
              Please choose at least one dish.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={create.isPending}>
              Add menu to the website
            </Button>
            <Button type="submit" value="hidden" variant="secondary" busy={create.isPending}>
              Save, but keep it hidden
            </Button>
          </div>
          <ErrorNotice error={create.error} />
        </div>
      </form>
    </div>
  );
}

/** The dishes to tick. One that is missing can be added without leaving the page. */
function MenuDishes({ chosen, onChange, others = [] }: { chosen: string[]; onChange: (chosen: string[]) => void; others?: PickableDish[] }) {
  const query = useDishes();
  const courses = useGroups("courses");
  const add = useChange(adminDishes, DISHES_KEY);
  const [draft, setDraft] = useState({ name: "", categoryId: "" });
  const isComplete = draft.name.trim() !== "" && draft.categoryId !== "";
  const addDish = () =>
    add.mutate(
      { method: "POST", path: "/admin/dishes", body: { ...draft, isPremium: false, isFeatured: false, rotatesDaily: false, isActive: true, imageUrl: null } },
      {
        onSuccess: (dishes) => {
          // Someone else may have added another one meanwhile.
          onChange([...chosen, ...dishes.filter((dish) => isSame(dish.name, draft.name)).map(({ id }) => id).filter((id) => !chosen.includes(id))]);
          setDraft({ name: "", categoryId: draft.categoryId });
        },
      },
    );
  return (
    <>
      <LoadState query={query} label="dishes">
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      {query.data && courses.data && <BreakfastDishes known={query.data} chosen={chosen} onChange={onChange} />}
      {query.data && <DishPicker dishes={[...query.data.filter((dish) => dish.isActive && !isSame(dish.course, BREAKFAST)), ...others]} chosen={chosen} onChange={onChange} />}
      <div role="group" aria-label="A dish that is not listed" className="mt-6 rounded-lg border border-line bg-white p-5">
        <p className="mb-3 font-medium">Is a dish missing? Add it here.</p>
        <div className="grid items-end gap-4 sm:grid-cols-[1.4fr_1fr_auto]">
          <TextField
            label="New dish"
            maxLength={100}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            // Enter adds the dish. It must not send the menu.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (isComplete && !add.isPending) addDish();
            }}
          />
          <Select label="Kind of dish" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
            <option value="">Choose…</option>
            {courses.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Button variant="secondary" disabled={!isComplete} busy={add.isPending} onClick={addDish}>
            Add dish
          </Button>
        </div>
        <ErrorNotice error={add.error} />
      </div>
    </>
  );
}

const BREAKFAST = "Breakfast";
const BREAKFAST_ITEMS = "catering.breakfastItems";
const isSame = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The dishes of the category “Breakfast”, with common ones to tick. Such a name becomes a dish when it is first ticked. */
function BreakfastDishes({ known, chosen, onChange }: { known: AdminDish[]; chosen: string[]; onChange: (chosen: string[]) => void }) {
  const client = useQueryClient();
  const courses = useGroups("courses");
  const { value: suggested = [] } = useSetting(BREAKFAST_ITEMS, z.array(z.string()));
  const [typed, setTyped] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["admin"] });
  const add = useMutation({
    mutationFn: async (name: string) => {
      const find = (list: z.output<typeof groups> = []) => list.find((course) => isSame(course.name, BREAKFAST))?.id;
      const categoryId = find(courses.data) ?? find(await requestChange(groups, "POST", "/admin/courses", { name: BREAKFAST, sortOrder: 0 }));
      return requestChange(adminDishes, "POST", "/admin/dishes", { name, categoryId, isPremium: false, isFeatured: false, rotatesDaily: false, isActive: true, imageUrl: null });
    },
    onSuccess: (dishes, name) => {
      client.setQueryData(DISHES_KEY, dishes);
      onChange([...chosen, ...dishes.filter((dish) => isSame(dish.name, name)).map(({ id }) => id)]);
      setTyped((now) => (isSame(now, name) ? "" : now));
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["admin", "courses"] }),
  });
  const remove = useMutation({
    mutationFn: async ({ id, name }: { id?: string; name: string }) => {
      const rest = suggested.filter((other) => !isSame(other, name));
      if (rest.length < suggested.length) await requestChange(z.unknown(), "PATCH", "/admin/settings", { values: { [BREAKFAST_ITEMS]: rest } });
      if (id) await requestChange(z.unknown(), "DELETE", `/admin/dishes/${id}`);
    },
    onSuccess: async (_, { id }) => {
      if (id) onChange(chosen.filter((other) => other !== id));
      await refresh();
    },
    onError: () => void refresh(),
  });
  const place = (name: string) => suggested.findIndex((other) => isSame(other, name)) >>> 0;
  const items: { id?: string; name: string }[] = [
    ...known.filter((dish) => dish.isActive && isSame(dish.course, BREAKFAST)),
    ...suggested.filter((name) => !known.some((dish) => isSame(dish.name, name))).map((name) => ({ name })),
  ].sort((a, b) => place(a.name) - place(b.name));
  const addTyped = () => {
    if (typed.trim() !== "" && !add.isPending) add.mutate(typed.trim());
  };
  return (
    <div role="group" aria-label="Breakfast dishes" className="mb-8 rounded-lg border border-line bg-white p-5">
      <h3 className="text-xl text-green">Breakfast</h3>
      <p className="mt-1 mb-3 text-muted">Tick what this menu has. Delete takes an item off this list and out of every menu.</p>
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {items.map(({ id, name }) => (
          <li key={name} className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line py-2">
            <Checkbox
              label={name}
              checked={id ? chosen.includes(id) : add.isPending && add.variables === name}
              disabled={add.isPending}
              onChange={(e) => {
                if (!id) add.mutate(name);
                else onChange(e.target.checked ? [...chosen, id] : chosen.filter((other) => other !== id));
              }}
            />
            <ConfirmDelete name={name} busy={remove.isPending} error={remove.variables?.name === name ? remove.error : null} onConfirm={() => remove.mutate({ id, name })}>
              {id && "It leaves every menu that has it. Bookings already made keep it."}
            </ConfirmDelete>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid items-end gap-4 sm:grid-cols-[1fr_auto]">
        <TextField
          label="Add a breakfast item"
          maxLength={100}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          // Enter adds the item. It must not send the menu.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            addTyped();
          }}
        />
        <Button variant="secondary" disabled={typed.trim() === ""} busy={add.isPending} onClick={addTyped}>
          Add item
        </Button>
      </div>
      <ErrorNotice error={add.error} />
    </div>
  );
}

export function MenuPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const queryKey = ["admin", "menu", slug];
  const query = useQuery({ queryKey, queryFn: () => request(adminMenu, "GET", `/admin/menus/${encodeURIComponent(slug)}`) });
  const change = useChange(adminMenu, queryKey);
  if (!query.data) {
    return (
      <div className="max-w-3xl">
        <TextLink href="/admin/menus">All menus</TextLink>
        <LoadState query={query} label="menu details">
          <EditorSkeleton />
        </LoadState>
      </div>
    );
  }
  const menu = query.data;
  const path = `/admin/menus/${encodeURIComponent(slug)}` as const;
  return (
    <div className="max-w-3xl">
      <TextLink href="/admin/menus">All menus</TextLink>
      <AdminTitle title={menu.name}>
        <p>
          {menu.isActive ? "Shown on the website. " : "Hidden from customers. "}
          {menu.isActive && <TextLink href={`/catering/${slug}`}>See it on the site</TextLink>}
        </p>
      </AdminTitle>
      {/* In view wherever on this long page the change was made. */}
      <div className="sticky top-20 z-10 empty:hidden">
        <ErrorNotice error={change.error} />
      </div>
      <div className="mb-10 flex flex-wrap items-center gap-4">
        <Button variant={menu.isActive ? "secondary" : "primary"} disabled={!menu.isActive && menu.items.length === 0} busy={change.isPending} onClick={() => change.mutate({ method: "PATCH", path: `${path}/status`, body: { isActive: !menu.isActive } })}>
          {menu.isActive ? "Hide menu" : "Show menu"}
        </Button>
        <DeleteButton name={menu.name} path={path} backTo="/admin/menus">{MENU_DELETED}</DeleteButton>
        {menu.items.length === 0 && <p>Add dishes before showing this menu.</p>}
      </div>

      <h2 className="mb-4 text-2xl text-green">Details</h2>
      <DetailsForm menu={menu} busy={change.isPending} onSave={(body) => change.mutate({ method: "PUT", path, body })} />
      <DishesForm key={menu.items.map((item) => item.id).join()} menu={menu} busy={change.isPending} onSave={(dishIds) => change.mutate({ method: "PUT", path: `${path}/dishes`, body: { dishIds } })} />
    </div>
  );
}

function MealsField({ meals, onChange }: { meals: Meal[]; onChange: (meals: Meal[]) => void }) {
  return (
    <fieldset className="sm:col-span-2">
      <legend className="font-medium">Served for</legend>
      <div className="flex flex-wrap gap-x-8">
        {SLOTS.map((meal) => (
          <Checkbox key={meal} label={SLOT_NAMES[meal]} checked={meals.includes(meal)} onChange={(e) => onChange(SLOTS.filter((m) => (m === meal ? e.target.checked : meals.includes(m))))} />
        ))}
      </div>
      <p className="text-muted">Customers can book this menu only for these meals. Tick at least one. The times are in Settings.</p>
    </fieldset>
  );
}

function DetailsForm({ menu, busy, onSave }: { menu: AdminMenu; busy: boolean; onSave: (body: object) => void }) {
  const category = useMenuCategoryChoice();
  const client = useQueryClient();
  const { draft, setDraft, forget, notice } = useDraft(`menu-${menu.slug}`, {
    name: menu.name,
    description: menu.description ?? "",
    categoryId: menu.categoryId ?? "",
    pricePerPerson: menu.pricePerPerson,
    minGuests: String(menu.minGuests),
    maxGuests: menu.maxGuests?.toString() ?? "",
    isFeatured: menu.isFeatured,
    meals: menu.meals,
    sortOrder: String(menu.sortOrder),
    imageUrl: menu.imageUrl ?? "",
    imageAlt: menu.imageAlt ?? "",
    events: null as string[] | null,
  });
  const saving = useMutation({
    mutationFn: async (categoryId: string) => {
      const id = await category.save(categoryId);
      if (draft.events) await saveMenuEvents(menu.slug, draft.events);
      return id;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
  const { meals } = draft;
  return (
    <form
      className="grid items-start gap-5 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        saving.mutate(draft.categoryId, {
          onSuccess: (categoryId) => {
            setDraft((now) => ({ ...now, categoryId: categoryId ?? "" }));
            forget();
            onSave({
              ...draft,
              // Saved already, with the events.
              events: undefined,
              categoryId,
              minGuests: Number(draft.minGuests),
              maxGuests: draft.maxGuests.trim() ? Number(draft.maxGuests) : null,
              sortOrder: Number(draft.sortOrder),
              imageUrl: draft.imageUrl || null,
            });
          },
        });
      }}
    >
      <div className="empty:hidden sm:col-span-2">{notice}</div>
      <TextField className="sm:col-span-2" label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <TextArea className="sm:col-span-2" label="Description (optional)" maxLength={1000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <TextField label="Price per person, in rupees" inputMode="decimal" required value={draft.pricePerPerson} onChange={(e) => setDraft({ ...draft, pricePerPerson: e.target.value })} />
      <CategoryField choice={category} value={draft.categoryId} onChange={(categoryId) => setDraft({ ...draft, categoryId })} />
      <TextField label="Fewest guests" inputMode="numeric" pattern="[0-9]+" required value={draft.minGuests} onChange={(e) => setDraft({ ...draft, minGuests: e.target.value })} />
      <TextField label="Most guests" hint="Empty: the general number in Settings" inputMode="numeric" pattern="[0-9]*" value={draft.maxGuests} onChange={(e) => setDraft({ ...draft, maxGuests: e.target.value })} />
      <TextField label="Position in the list" hint="Lowest first" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
      {meals && (
        <MealsField meals={meals} onChange={(next) => setDraft({ ...draft, meals: next })} />
      )}
      <EventsField menu={menu.slug} category={category.nameOf(draft.categoryId)} chosen={draft.events ?? null} onChange={(events) => setDraft({ ...draft, events })} />
      <Checkbox label="Put it first on the home page" checked={draft.isFeatured} onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })} />
      <div className="space-y-4 sm:col-span-2">
        <PhotoField label="Photograph" folder="menus" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
        <p className="text-muted">Without one, the website draws this menu on a banana leaf.</p>
        {draft.imageUrl && <TextField label="What the photograph shows" hint="Read out to people who cannot see it" required maxLength={200} value={draft.imageAlt} onChange={(e) => setDraft({ ...draft, imageAlt: e.target.value })} />}
      </div>
      <div className="empty:hidden sm:col-span-2">
        <ErrorNotice error={saving.error} />
      </div>
      <Button type="submit" busy={busy || saving.isPending} className="sm:justify-self-start">
        Save details
      </Button>
    </form>
  );
}

function DishesForm({ menu, busy, onSave }: { menu: AdminMenu; busy: boolean; onSave: (dishIds: string[]) => void }) {
  const saved = menu.items.map((item) => item.dishId);
  const { draft: { chosen }, setDraft, forget, notice } = useDraft(`menu-dishes-${menu.slug}`, { chosen: saved });
  const setChosen = (next: string[]) => setDraft({ chosen: next });
  const hidden = menu.items.filter((item) => !item.isActive).map((item) => ({ id: item.dishId, name: `${item.name} (hidden)`, course: item.course }));
  return (
    <form
      className="mt-12"
      onSubmit={(event) => {
        event.preventDefault();
        forget();
        onSave(chosen);
      }}
    >
      {notice}
      <h2 className="mb-4 text-2xl text-green">Dishes, {chosen.length} chosen</h2>
      <MenuDishes chosen={chosen} onChange={setChosen} others={hidden} />
      <Button type="submit" className="mt-5" disabled={chosen.join() === saved.join()} busy={busy}>
        Save dishes
      </Button>
    </form>
  );
}
