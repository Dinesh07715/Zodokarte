"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { Button, Checkbox, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { SLOT_NAMES, SLOTS } from "@/features/booking/api";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminMenu, menuList, requestChange, useChange, type AdminMenu } from "./api";
import { useGroups } from "./categories-page";
import { DishPicker } from "./dish-picker";
import { PhotoField } from "./photo-field";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { EditorSkeleton } from "./skeletons";

export function MenusPage() {
  const query = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus"), refetchOnMount: "always" });
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Menus">
        <p>Catering menus with their dishes, prices and what customers may change. Changes show on the website at once; bookings already made keep their price.</p>
      </AdminTitle>
      <NewMenu />
      <LoadState query={query} label="menus">
        <SimpleRowsSkeleton />
      </LoadState>
      <ul className="divide-y divide-line">
        {query.data?.map((menu) => (
          <li key={menu.slug} className="py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href={`/admin/menus/${menu.slug}`} className="text-lg font-semibold text-green hover:underline">
                {menu.name}
              </Link>
              <span className={menu.isActive ? "text-muted" : "font-semibold text-terracotta"}>{menu.isActive ? "Shown" : "Hidden"}</span>
              {menu.isCustomizable && menu.optionCount === 0 && <PendingBadge />}
            </div>
            <p>
              {rupees(menu.pricePerPerson)} per person, {menu.dishCount} dishes, {menu.isCustomizable ? `${menu.optionCount} swaps and extras` : "no changes allowed"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewMenu() {
  const router = useRouter();
  const empty = { name: "", pricePerPerson: "", minGuests: "" };
  const [draft, setDraft] = useState(empty);
  const create = useMutation({
    mutationFn: () => requestChange(adminMenu, "POST", "/admin/menus", { ...draft, minGuests: Number(draft.minGuests), categoryId: null, maxGuests: null, isFeatured: false, sortOrder: 0, imageUrl: null }),
    onSuccess: ({ slug }) => {
      setDraft(empty);
      router.push(`/admin/menus/${slug}`);
    },
  });
  return (
    <form
      aria-label="New menu"
      className="mb-8 space-y-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate();
      }}
    >
      <div className="grid items-end gap-4 sm:grid-cols-[2fr_1fr_1fr]">
        <TextField label="New menu" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Rupees per person" inputMode="decimal" required value={draft.pricePerPerson} onChange={(e) => setDraft({ ...draft, pricePerPerson: e.target.value })} />
        <TextField label="Fewest guests" inputMode="numeric" pattern="[0-9]+" required value={draft.minGuests} onChange={(e) => setDraft({ ...draft, minGuests: e.target.value })} />
      </div>
      <Button type="submit" busy={create.isPending}>
        Add hidden menu
      </Button>
      <ErrorNotice error={create.error} />
    </form>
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
  const remove = (what: "swaps" | "addons", id: string) => change.mutate({ method: "DELETE", path: `${path}/${what}/${id}` });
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
        <Button variant={menu.isActive ? "danger" : "primary"} disabled={!menu.isActive && menu.items.length === 0} busy={change.isPending} onClick={() => change.mutate({ method: "PATCH", path: `${path}/status`, body: { isActive: !menu.isActive } })}>
          {menu.isActive ? "Hide menu" : "Show menu"}
        </Button>
        {menu.items.length === 0 && <p>Add dishes before showing this menu.</p>}
      </div>

      <h2 className="mb-4 text-2xl text-green">Details</h2>
      <DetailsForm menu={menu} busy={change.isPending} onSave={(body) => change.mutate({ method: "PUT", path, body })} />
      <DishesForm key={menu.items.map((item) => item.id).join()} menu={menu} busy={change.isPending} onSave={(dishIds) => change.mutate({ method: "PUT", path: `${path}/dishes`, body: { dishIds } })} />

      <h2 className="mt-12 mb-4 text-2xl text-green">Changes by customers {menu.isCustomizable && menu.optionCount === 0 && <PendingBadge />}</h2>
      <RulesForm key={`${menu.isCustomizable} ${menu.customizationMinGuests}`} menu={menu} busy={change.isPending} onSave={(body) => change.mutate({ method: "PATCH", path, body })} />

      <section className="mt-12">
        <h2 className="mb-3 text-2xl text-green">Dish swaps</h2>
        <ul className="mb-6 divide-y divide-line">
          {menu.items.flatMap((item) =>
            item.swaps.map((swap) => (
              <li key={swap.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  {swap.name} instead of {item.name}: {Number(swap.extraPerPerson) > 0 ? `+${rupees(swap.extraPerPerson)} per person` : "no extra charge"}
                </span>
                <Button variant="danger" busy={change.isPending} onClick={() => remove("swaps", swap.id)} aria-label={`Remove ${swap.name}`}>
                  Remove
                </Button>
              </li>
            )),
          )}
        </ul>
        <SwapForm menu={menu} busy={change.isPending} onAdd={(body, done) => change.mutate({ method: "POST", path: `${path}/swaps`, body }, { onSuccess: done })} />
      </section>

      <section className="mt-12">
        <h2 className="mb-3 text-2xl text-green">Extras</h2>
        <ul className="mb-6 divide-y divide-line">
          {menu.addons.map((addon) => (
            <li key={addon.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                {addon.name}: {rupees(addon.price)} {addon.chargeType === "FLAT" ? "per booking" : "per person"}
                {addon.onEveryMenu && ", on every menu"}
              </span>
              <Button variant="danger" busy={change.isPending} onClick={() => remove("addons", addon.id)} aria-label={`Remove ${addon.name}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <AddonForm busy={change.isPending} onAdd={(body, done) => change.mutate({ method: "POST", path: `${path}/addons`, body }, { onSuccess: done })} />
      </section>
    </div>
  );
}

function DetailsForm({ menu, busy, onSave }: { menu: AdminMenu; busy: boolean; onSave: (body: object) => void }) {
  const categories = useGroups("menu-categories");
  const [draft, setDraft] = useState({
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
  });
  const { meals } = draft;
  return (
    <form
      className="grid gap-5 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          ...draft,
          categoryId: draft.categoryId || null,
          minGuests: Number(draft.minGuests),
          maxGuests: draft.maxGuests.trim() ? Number(draft.maxGuests) : null,
          sortOrder: Number(draft.sortOrder),
          imageUrl: draft.imageUrl || null,
        });
      }}
    >
      <TextField className="sm:col-span-2" label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <TextArea className="sm:col-span-2" label="Description (optional)" maxLength={1000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <TextField label="Price per person, in rupees" inputMode="decimal" required value={draft.pricePerPerson} onChange={(e) => setDraft({ ...draft, pricePerPerson: e.target.value })} />
      <Select label="Category" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
        <option value="">None</option>
        {categories.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <TextField label="Fewest guests" inputMode="numeric" pattern="[0-9]+" required value={draft.minGuests} onChange={(e) => setDraft({ ...draft, minGuests: e.target.value })} />
      <TextField label="Most guests" hint="Empty: the general number in Settings" inputMode="numeric" pattern="[0-9]*" value={draft.maxGuests} onChange={(e) => setDraft({ ...draft, maxGuests: e.target.value })} />
      <TextField label="Position in the list" hint="Lowest first" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
      {meals && (
        <fieldset className="sm:col-span-2">
          <legend className="font-medium">Served for</legend>
          <div className="flex flex-wrap gap-x-8">
            {SLOTS.map((meal) => (
              <Checkbox key={meal} label={SLOT_NAMES[meal]} checked={meals.includes(meal)} onChange={(e) => setDraft({ ...draft, meals: SLOTS.filter((m) => (m === meal ? e.target.checked : meals.includes(m))) })} />
            ))}
          </div>
          <p className="text-muted">Customers can book this menu only for these meals. Breakfast appears on the website once a menu for it is shown.</p>
        </fieldset>
      )}
      <Checkbox label="Show on the home page" checked={draft.isFeatured} onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })} />
      <div className="space-y-4 sm:col-span-2">
        <PhotoField label="Photograph" folder="menus" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
        <p className="text-muted">Without one, the website draws this menu on a banana leaf.</p>
        {draft.imageUrl && <TextField label="What the photograph shows" hint="Read out to people who cannot see it" required maxLength={200} value={draft.imageAlt} onChange={(e) => setDraft({ ...draft, imageAlt: e.target.value })} />}
      </div>
      <Button type="submit" busy={busy} className="sm:justify-self-start">
        Save details
      </Button>
    </form>
  );
}

function DishesForm({ menu, busy, onSave }: { menu: AdminMenu; busy: boolean; onSave: (dishIds: string[]) => void }) {
  const saved = menu.items.map((item) => item.dishId);
  const [chosen, setChosen] = useState(saved);
  const hidden = menu.items.filter((item) => !item.isActive).map((item) => ({ id: item.dishId, name: `${item.name} (hidden)`, course: item.course }));
  const losesSwaps = menu.items.some((item) => item.swaps.length > 0 && !chosen.includes(item.dishId));
  return (
    <form
      className="mt-12"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(chosen);
      }}
    >
      <h2 className="mb-4 text-2xl text-green">Dishes, {chosen.length} chosen</h2>
      <DishPicker dishes={[...menu.dishes, ...hidden]} chosen={chosen} onChange={setChosen} />
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={chosen.join() === saved.join()} busy={busy}>
          Save dishes
        </Button>
        <TextLink href="/admin/dishes">Add a dish that is not listed</TextLink>
      </div>
      {losesSwaps && <p className="mt-3 font-medium text-terracotta">Taking out a dish also removes its swaps.</p>}
    </form>
  );
}

function RulesForm({ menu, busy, onSave }: { menu: AdminMenu; busy: boolean; onSave: (body: object) => void }) {
  const [isCustomizable, setIsCustomizable] = useState(menu.isCustomizable);
  const [minimum, setMinimum] = useState(menu.customizationMinGuests?.toString() ?? "");
  return (
    <form
      className="space-y-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ isCustomizable, customizationMinGuests: minimum.trim() ? Number(minimum) : null });
      }}
    >
      <Checkbox label="Customers may change this menu" checked={isCustomizable} onChange={(e) => setIsCustomizable(e.target.checked)} />
      <TextField label="From this many guests" hint="Empty: the general number in Settings" inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
      <Button type="submit" busy={busy}>
        Save
      </Button>
    </form>
  );
}

function SwapForm({ menu, busy, onAdd }: { menu: AdminMenu; busy: boolean; onAdd: (body: object, done: () => void) => void }) {
  const [draft, setDraft] = useState({ menuItemId: "", replacementDishId: "", extraPerPerson: "" });
  const item = menu.items.find((i) => i.id === draft.menuItemId);
  const served = new Set(menu.items.map((i) => i.name));
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(draft, () => setDraft({ menuItemId: "", replacementDishId: "", extraPerPerson: "" }));
      }}
    >
      <Select label="Dish on the menu" required value={draft.menuItemId} onChange={(e) => setDraft({ ...draft, menuItemId: e.target.value, replacementDishId: "" })}>
        <option value="">Choose…</option>
        {menu.items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.course}: {i.name}
          </option>
        ))}
      </Select>
      <Select label="May be replaced by" required value={draft.replacementDishId} onChange={(e) => setDraft({ ...draft, replacementDishId: e.target.value })}>
        <option value="">Choose…</option>
        {menu.dishes
          .filter((dish) => !served.has(dish.name) && (!item || dish.course === item.course))
          .map((dish) => (
            <option key={dish.id} value={dish.id}>
              {dish.name}
            </option>
          ))}
      </Select>
      <TextField label="Extra per person, in rupees" hint="Write 0 if it costs nothing more" inputMode="decimal" required value={draft.extraPerPerson} onChange={(e) => setDraft({ ...draft, extraPerPerson: e.target.value })} />
      <div className="sm:col-span-2">
        <Button type="submit" variant="secondary" busy={busy}>
          Add swap
        </Button>
      </div>
    </form>
  );
}

function AddonForm({ busy, onAdd }: { busy: boolean; onAdd: (body: object, done: () => void) => void }) {
  const empty = { name: "", description: "", chargeType: "PER_PERSON", price: "", onEveryMenu: false };
  const [draft, setDraft] = useState(empty);
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(draft, () => setDraft(empty));
      }}
    >
      <TextField label="Name of the extra" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <TextField label="Description (optional)" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <Select label="Charged" value={draft.chargeType} onChange={(e) => setDraft({ ...draft, chargeType: e.target.value })}>
        <option value="PER_PERSON">Per person</option>
        <option value="FLAT">Once per booking</option>
      </Select>
      <TextField label="Price in rupees" inputMode="decimal" required value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
      <Checkbox label="Offer on every menu" checked={draft.onEveryMenu} onChange={(e) => setDraft({ ...draft, onEveryMenu: e.target.checked })} />
      <div className="sm:col-span-2">
        <Button type="submit" variant="secondary" busy={busy}>
          Add extra
        </Button>
      </div>
    </form>
  );
}
