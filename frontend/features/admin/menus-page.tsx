"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { Button, Checkbox, ErrorNotice, Loading, Select, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { AdminTitle, PendingBadge } from "./admin-shell";
import { adminMenu, menuList, useChange, type AdminMenu } from "./api";

export function MenusPage() {
  const query = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus") });
  return (
    <>
      <AdminTitle title="Menu changes">
        <p>Choose which dishes customers may swap, which extras they may add, and what each costs.</p>
      </AdminTitle>
      {query.isPending && <Loading />}
      <ErrorNotice error={query.error} />
      <ul className="divide-y divide-line">
        {query.data?.map((menu) => (
          <li key={menu.slug} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-4">
            <Link href={`/admin/menus/${menu.slug}`} className="text-lg font-semibold text-green hover:underline">
              {menu.name}
            </Link>
            {menu.optionCount === 0 ? <PendingBadge /> : <span>{menu.optionCount} swaps and extras</span>}
            <span className="text-muted">{menu.isCustomizable ? "Changes allowed" : "Changes not allowed"}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function MenuPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const queryKey = ["admin", "menu", slug];
  const query = useQuery({ queryKey, queryFn: () => request(adminMenu, "GET", `/admin/menus/${encodeURIComponent(slug)}`) });
  const change = useChange(adminMenu, queryKey);
  if (query.isPending) return <Loading />;
  if (!query.data) return <ErrorNotice error={query.error} />;
  const menu = query.data;
  const path = `/admin/menus/${encodeURIComponent(slug)}` as const;
  const remove = (what: "swaps" | "addons", id: string) => change.mutate({ method: "DELETE", path: `${path}/${what}/${id}` });
  return (
    <div className="max-w-3xl">
      <TextLink href="/admin/menus">All menus</TextLink>
      <AdminTitle title={menu.name}>{menu.optionCount === 0 && <PendingBadge />}</AdminTitle>
      <div className="mb-8 space-y-4 empty:hidden">
        <ErrorNotice error={change.error} />
      </div>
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
                <Button variant="danger" busy={change.isPending} onClick={() => remove("swaps", swap.id)}>
                  Remove<span className="sr-only">: {swap.name}</span>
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
              <Button variant="danger" busy={change.isPending} onClick={() => remove("addons", addon.id)}>
                Remove<span className="sr-only">: {addon.name}</span>
              </Button>
            </li>
          ))}
        </ul>
        <AddonForm busy={change.isPending} onAdd={(body, done) => change.mutate({ method: "POST", path: `${path}/addons`, body }, { onSuccess: done })} />
      </section>
    </div>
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
