"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, Select, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { adminDishes, useChange, type AdminDish } from "./api";
import { useGroups } from "./category-field";
import { DeleteButton } from "./delete-button";
import { useDraft } from "./use-draft";
import { PhotoField } from "./photo-field";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

export const DISHES_KEY = ["admin", "dishes"];
export const useDishes = () => useQuery({ queryKey: DISHES_KEY, queryFn: () => request(adminDishes, "GET", "/admin/dishes") });

export function DishesPage() {
  const query = useDishes();
  const [search, setSearch] = useState("");
  /** The dish being changed, or "new". */
  const place = useDraft<{ open: string | null }>("dishes-open", { open: null });
  const { open } = place.draft;
  const setOpen = (id: string | null) => place.setDraft({ open: id });
  const found = query.data?.filter((dish) => `${dish.name} ${dish.course}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 max-sm:mb-8">
        <AdminTitle title="Catering products">
          <p>Everything you cook for catering, such as White Rice. You choose from these for your menus and the daily menu. Snacks are apart, under Snacks.</p>
        </AdminTitle>
        {open !== "new" && <Button onClick={() => setOpen("new")}>Add product</Button>}
      </div>
      <div className="mb-8 rounded-lg bg-sand p-6">
        {open === "new" ? (
          <>
            <h2 className="mb-4 text-2xl text-green">New catering product</h2>
            <DishForm onClose={() => setOpen(null)} />
          </>
        ) : (
          <TextField label="Find a product" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
      </div>
      <LoadState query={query} label="products">
        <SimpleRowsSkeleton withButton />
      </LoadState>
      {found?.length === 0 && <p className="text-lg">No products match.</p>}
      {[...Map.groupBy(found ?? [], (dish) => dish.course)].map(([course, dishes]) => (
        <section key={course} className="mb-10">
          <h2 className="mb-1 text-2xl text-green">{course}</h2>
          <ul className="divide-y divide-line">
            {dishes.map((dish) => (
              <li key={dish.id} className="py-3">
                {open === dish.id ? (
                  <DishForm dish={dish} onClose={() => setOpen(null)} />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    {dish.imageUrl && <Image src={dish.imageUrl} alt="" width={64} height={64} className="size-16 rounded-md object-cover" />}
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="text-lg font-medium">{dish.name}</p>
                      <p className="text-muted">
                        {[!dish.isActive && "Hidden", dish.isPremium && "Premium", dish.isFeatured && "On the home page", dish.rotatesDaily && "Changes daily", dish.menus.length > 0 ? `On ${dish.menus.join(", ")}` : "On no menu"].filter(Boolean).join(". ")}
                      </p>
                    </div>
                    <Button variant="secondary" aria-label={`Change ${dish.name}`} onClick={() => setOpen(dish.id)}>
                      Change
                    </Button>
                    <DeleteButton name={dish.name} path={`/admin/dishes/${dish.id}`}>
                      {dish.menus.length > 0 && `It also goes from ${dish.menus.join(", ")}. `}Bookings already made stay as they are.
                    </DeleteButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DishForm({ dish, onClose }: { dish?: AdminDish; onClose: () => void }) {
  const courses = useGroups("courses");
  const change = useChange(adminDishes, DISHES_KEY);
  const { draft, setDraft, forget, notice } = useDraft(`dish-${dish?.id ?? "new"}`, {
    name: dish?.name ?? "",
    description: dish?.description ?? "",
    categoryId: dish?.categoryId ?? "",
    isPremium: dish?.isPremium ?? false,
    isFeatured: dish?.isFeatured ?? false,
    rotatesDaily: dish?.rotatesDaily ?? false,
    isActive: dish?.isActive ?? true,
    imageUrl: dish?.imageUrl ?? "",
  });
  const close = () => {
    forget();
    onClose();
  };
  return (
    <form
      aria-label={dish ? `Change ${dish.name}` : "New catering product"}
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const body = { ...draft, imageUrl: draft.imageUrl || null };
        change.mutate(dish ? { method: "PUT", path: `/admin/dishes/${dish.id}`, body } : { method: "POST", path: "/admin/dishes", body }, { onSuccess: close });
      }}
    >
      <div className="empty:hidden sm:col-span-2">{notice}</div>
      <TextField label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <Select label="Category" required value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
        <option value="">Choose…</option>
        {courses.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <TextField className="sm:col-span-2" label="Description (optional)" maxLength={500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      <div className="sm:col-span-2">
        <Checkbox label="Premium (a note for staff)" checked={draft.isPremium} onChange={(e) => setDraft({ ...draft, isPremium: e.target.checked })} />
        <Checkbox label="Show under popular dishes on the home page" checked={draft.isFeatured} onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })} />
        <Checkbox label="Stands for whatever is cooked that day, such as “Curry of the day”" checked={draft.rotatesDaily} onChange={(e) => setDraft({ ...draft, rotatesDaily: e.target.checked })} />
        <Checkbox label="In use (otherwise it disappears from every menu)" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
      </div>
      <div className="sm:col-span-2">
        <PhotoField label="Photograph (optional)" folder="dishes" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" busy={change.isPending}>
          {dish ? "Save product" : "Add product"}
        </Button>
        <Button variant="secondary" onClick={close}>
          Close
        </Button>
        <TextLink href="/admin/menus#dish-categories">Change the categories</TextLink>
      </div>
      <div className="empty:hidden sm:col-span-2">
        <ErrorNotice error={change.error} />
      </div>
    </form>
  );
}
