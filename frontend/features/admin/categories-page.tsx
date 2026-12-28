"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, TextField } from "@/components/form";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { adminCategories, groups, useChange, type AdminCategory, type Group } from "./api";
import { CategoryPhotos, type Pictures } from "./category-photos";
import { CATEGORIES_KEY, useCategories } from "./products-page";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

export const useGroups = (path: "courses" | "menu-categories") => useQuery({ queryKey: ["admin", path], queryFn: () => request(groups, "GET", `/admin/${path}`) });

export function CategoriesPage({ pictures }: { pictures: Pictures }) {
  return (
    <div className="max-w-4xl space-y-14">
      <AdminTitle title="Categories">
        <p>How dishes, menus and snacks are grouped. The lowest position comes first.</p>
      </AdminTitle>
      <Groups path="courses" title="Courses" noun="dish" plural="dishes" help="Such as rice, dal or sweets, in the order they are served." />
      <Groups path="menu-categories" title="Menu categories" noun="menu" plural="menus" help="Optional. Shown with each menu, such as the occasion it is for." />
      <SnackCategories />
      <CategoryPhotos {...pictures} />
    </div>
  );
}

function Groups({ path, title, noun, plural, help }: { path: "courses" | "menu-categories"; title: string; noun: string; plural: string; help: string }) {
  const query = useGroups(path);
  const add = useChange(groups, ["admin", path]);
  const [name, setName] = useState("");
  const singular = title.toLowerCase().replace("categories", "category").replace("courses", "course");
  return (
    <section>
      <h2 className="mb-2 text-2xl text-green">{title}</h2>
      <p className="mb-5 text-lg text-muted">{help}</p>
      <LoadState query={query} label={title.toLowerCase()}>
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      <ul className="divide-y divide-line">
        {query.data?.map((group) => (
          <GroupRow key={JSON.stringify(group)} group={group} path={path} noun={group.count === 1 ? noun : plural} />
        ))}
      </ul>
      <form
        className="mt-6 flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const last = Math.max(0, ...(query.data ?? []).map((g) => g.sortOrder));
          add.mutate({ method: "POST", path: `/admin/${path}`, body: { name, sortOrder: last + 1 } }, { onSuccess: () => setName("") });
        }}
      >
        <TextField className="grow" label={`New ${singular}`} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" busy={add.isPending}>
          Add {singular}
        </Button>
      </form>
      <ErrorNotice error={add.error} />
    </section>
  );
}

function GroupRow({ group: { id, name, sortOrder, count }, path, noun }: { group: Group; path: string; noun: string }) {
  const [draft, setDraft] = useState({ name, sortOrder: String(sortOrder) });
  const change = useChange(groups, ["admin", path]);
  const isChanged = draft.name !== name || draft.sortOrder !== String(sortOrder);
  return (
    <li className="py-4">
      <form
        className="grid items-end gap-4 sm:grid-cols-[1fr_6rem_7rem]"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PUT", path: `/admin/${path}/${id}`, body: { name: draft.name, sortOrder: Number(draft.sortOrder) } });
        }}
      >
        <TextField label={`Name (${count} ${noun})`} required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Position" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
        {isChanged && (
          <Button type="submit" busy={change.isPending} aria-label={`Save ${name}`}>
            Save
          </Button>
        )}
      </form>
      <ErrorNotice error={change.error} />
    </li>
  );
}

function SnackCategories() {
  const query = useCategories();
  const add = useChange(adminCategories, CATEGORIES_KEY);
  const [name, setName] = useState("");
  return (
    <section className="mt-14">
      <h2 className="mb-2 text-2xl text-green">Snack categories</h2>
      <p className="mb-5 text-lg text-muted">Hiding a category also hides its products.</p>
      <LoadState query={query} label="snack categories">
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      <ul className="divide-y divide-line">
        {query.data?.map((category) => (
          <CategoryRow key={JSON.stringify(category)} category={category} />
        ))}
      </ul>
      <form
        className="mt-6 flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate({ method: "POST", path: "/admin/product-categories", body: { name, isActive: true, sortOrder: query.data?.length ?? 0 } }, { onSuccess: () => setName("") });
        }}
      >
        <TextField className="grow" label="New category" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" busy={add.isPending}>
          Add category
        </Button>
      </form>
      <ErrorNotice error={add.error} />
    </section>
  );
}

function CategoryRow({ category: { id, productCount, ...saved } }: { category: AdminCategory }) {
  const [draft, setDraft] = useState({ ...saved, sortOrder: String(saved.sortOrder) });
  const change = useChange(adminCategories, CATEGORIES_KEY);
  const isChanged = draft.name !== saved.name || draft.isActive !== saved.isActive || draft.sortOrder !== String(saved.sortOrder);
  return (
    <li className="py-4">
      <form
        className="grid items-end gap-4 sm:grid-cols-[2fr_6rem_1fr_7rem]"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PUT", path: `/admin/product-categories/${id}`, body: { ...draft, sortOrder: Number(draft.sortOrder) } });
        }}
      >
        <TextField label={`Category name (${productCount} ${productCount === 1 ? "product" : "products"})`} required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Position" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
        <Checkbox label="Shown" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
        {isChanged && (
          <Button type="submit" busy={change.isPending} aria-label={`Save ${saved.name}`}>
            Save
          </Button>
        )}
      </form>
      <ErrorNotice error={change.error} />
    </li>
  );
}
