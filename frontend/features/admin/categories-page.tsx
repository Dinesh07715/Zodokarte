"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { TextLink } from "@/components/section";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { adminCategories, groups, menuList, useChange } from "./api";
import { useCategories, useGroups } from "./category-field";
import { CategoryPhotos, type Picture } from "./category-photos";
import { useDishes } from "./dishes-page";

type Path = "courses" | "menu-categories" | "product-categories";
interface Row {
  id: string;
  name: string;
  sortOrder: number;
  count: number;
  /** The names of what is in it. */
  contents?: string[];
  /** Only snack categories can be hidden. */
  isActive?: boolean;
}
const useRowChange = (path: Path) => useChange(path === "product-categories" ? adminCategories : groups, ["admin", path]);

export function CategoriesPage() {
  const menus = useGroups("menu-categories");
  const courses = useGroups("courses");
  const allMenus = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus") });
  const dishes = useDishes();
  const menuRows = menus.data?.map((row) => ({ ...row, contents: allMenus.data?.filter((menu) => menu.category === row.name).map(({ name }) => name) }));
  const courseRows = courses.data?.map((row) => ({ ...row, contents: dishes.data?.filter((dish) => dish.categoryId === row.id && dish.isActive).map(({ name }) => name) }));
  return (
    <div className="max-w-3xl space-y-14">
      <AdminTitle title="Categories">
        <p>These help customers find a menu on the website.</p>
        <TextLink href="/admin/categories/photos">Change their photos</TextLink>
      </AdminTitle>
      <CategoryList path="menu-categories" query={menus} rows={menuRows} title="Menu categories" one="menu category" noun={["menu", "menus"]} help="Such as Weddings or Office lunches. You choose one when you add a menu." />
      <CategoryList path="courses" query={courses} rows={courseRows} title="Dish categories" one="dish category" noun={["dish", "dishes"]} help="Such as Rice, Dal or Sweets, in the order they are served. Your dishes are sorted by these." />
      <TextLink href="/admin/dishes">Add or change a dish</TextLink>
    </div>
  );
}

export function SnackCategoriesPage() {
  const query = useCategories();
  return (
    <div className="max-w-3xl space-y-14">
      <AdminTitle title="Snack categories">
        <p>You choose one when you add a product. Hiding a category also hides its products.</p>
        <TextLink href="/admin/snack-categories/photos">Change their photos</TextLink>
      </AdminTitle>
      <CategoryList path="product-categories" query={query} rows={query.data?.map(({ productCount, ...row }) => ({ ...row, count: productCount }))} title="Your categories" one="category" noun={["product", "products"]} />
    </div>
  );
}

export function CategoryPhotosPage({ pictures, isForSnacks }: { pictures: Picture[]; isForSnacks?: boolean }) {
  return (
    <div className="max-w-4xl">
      <TextLink href={isForSnacks ? "/admin/snack-categories" : "/admin/categories"}>Categories</TextLink>
      <AdminTitle title={isForSnacks ? "Snack category photos" : "Category photos"}>
        <p>{isForSnacks ? "Shown on your home page and your Snacks page. A category without products is not shown." : "The pictures of the categories on your home page."}</p>
      </AdminTitle>
      <CategoryPhotos
        pictures={pictures}
        help={isForSnacks ? "Without your photo, a category shows the photo of one of its products, an example photo or a drawing." : "Shown under “Shop by categories”. Without your photo, an event shows an example photo and the others a drawing."}
      />
    </div>
  );
}

interface ListProps {
  path: Path;
  query: UseQueryResult<unknown>;
  rows?: Row[];
  title: string;
  /** What one of them is called. */
  one: string;
  noun: [one: string, many: string];
  help?: string;
}

function CategoryList({ path, query, rows, title, one, noun, help }: ListProps) {
  const add = useRowChange(path);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section>
      <h2 className="mb-2 text-2xl text-green">{title}</h2>
      {help && <p className="mb-5 text-lg text-muted">{help}</p>}
      <form
        className="mb-4 flex flex-wrap items-end gap-4 rounded-lg bg-sand p-6"
        onSubmit={(event) => {
          event.preventDefault();
          const last = Math.max(0, ...(rows ?? []).map((row) => row.sortOrder));
          add.mutate({ method: "POST", path: `/admin/${path}`, body: { name, sortOrder: last + 1, ...(path === "product-categories" && { isActive: true }) } }, { onSuccess: () => setName("") });
        }}
      >
        <TextField className="grow" label={`New ${one}`} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" busy={add.isPending}>
          Add {one}
        </Button>
      </form>
      <ErrorNotice error={add.error} />
      <LoadState query={query} label={title.toLowerCase()}>
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      {rows?.length === 0 && <p className="text-lg">None yet.</p>}
      <ul className="divide-y divide-line">
        {rows?.map((row) => (
          <li key={row.id} className="py-3">
            {open === row.id ? (
              <RowForm path={path} row={row} onClose={() => setOpen(null)} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-lg font-medium">{row.name}</p>
                  {!!row.contents?.length && <p>{row.contents.join(", ")}</p>}
                  <p className="text-muted">
                    {row.count} {row.count === 1 ? noun[0] : noun[1]}
                    {row.isActive === false && ". Hidden"}
                  </p>
                </div>
                <Button variant="secondary" aria-label={`Change ${row.name}`} onClick={() => setOpen(row.id)}>
                  Change
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RowForm({ path, row, onClose }: { path: Path; row: Row; onClose: () => void }) {
  const [draft, setDraft] = useState({ name: row.name, sortOrder: String(row.sortOrder), ...(row.isActive !== undefined && { isActive: row.isActive }) });
  const change = useRowChange(path);
  return (
    <form
      aria-label={`Change ${row.name}`}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate({ method: "PUT", path: `/admin/${path}/${row.id}`, body: { ...draft, sortOrder: Number(draft.sortOrder) } }, { onSuccess: onClose });
      }}
    >
      <div className="grid items-start gap-4 sm:grid-cols-[1fr_10rem]">
        <TextField label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Position" hint="Lowest first" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
      </div>
      {draft.isActive !== undefined && <Checkbox label="Shown on the website" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={change.isPending}>
          Save
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      <ErrorNotice error={change.error} />
    </form>
  );
}
