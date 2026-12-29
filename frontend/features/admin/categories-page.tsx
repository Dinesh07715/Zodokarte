"use client";

import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import Image from "next/image";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { TextLink } from "@/components/section";
import { ALL_SNACKS } from "@/features/snacks/photo-keys";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { adminCategories, groups, menuList, useChange } from "./api";
import { useCategories, useGroups } from "./category-field";
import { CategoryPhotos, type Picture } from "./category-photos";
import { DeleteButton } from "./delete-button";
import { useDishes } from "./dishes-page";
import { PhotoField } from "./photo-field";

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
  /** Only snack categories have it here. */
  photo?: string | null;
}
function useRowChange(path: Path) {
  const client = useQueryClient();
  const change = useChange(path === "product-categories" ? adminCategories : groups, ["admin", path]);
  // The photos are a setting, which the photo cards save as a whole.
  const refresh = () => void client.invalidateQueries({ queryKey: ["admin", "settings"] });
  return { ...change, mutate: (request: Parameters<typeof change.mutate>[0], { onSuccess }: { onSuccess: () => void }) => change.mutate(request, { onSuccess: () => { refresh(); onSuccess(); } }) };
}

/** The kinds of dish and of menu, below the menus. */
export function MenuCategories() {
  const menus = useGroups("menu-categories");
  const courses = useGroups("courses");
  const allMenus = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus") });
  const dishes = useDishes();
  const menuRows = menus.data?.map((row) => ({ ...row, contents: allMenus.data?.filter((menu) => menu.category === row.name).map(({ name }) => name) }));
  const courseRows = courses.data?.map((row) => ({ ...row, contents: dishes.data?.filter((dish) => dish.categoryId === row.id && dish.isActive).map(({ name }) => name) }));
  return (
    <div className="mt-14 space-y-12 border-t border-line pt-10">
      <div id="dish-categories" className="scroll-mt-6">
        <CategoryList path="courses" query={courses} rows={courseRows} title="Dish categories" one="dish category" noun={["dish", "dishes"]} help="Such as Rice, Dal or Sweets, in the order they are served. Your dishes are sorted by these." />
        <TextLink href="/admin/dishes">Add or change a catering product</TextLink>
      </div>
      <div>
      <CategoryList path="menu-categories" query={menus} rows={menuRows} title="Menu categories" one="menu category" noun={["menu", "menus"]} help="Such as Weddings or Office lunches. You choose one when you add a menu." />
        <TextLink href="/admin/categories/photos">Change the photos on the home page</TextLink>
      </div>
    </div>
  );
}

export function SnackCategoriesPage() {
  const query = useCategories();
  return (
    <div className="max-w-3xl space-y-14">
      <AdminTitle title="Snack categories">
        <p>You choose one when you add a product. Hiding a category also hides its products. Deleting it does not: they stay, without a category.</p>
      </AdminTitle>
      <CategoryList path="product-categories" query={query} rows={query.data?.map(({ productCount, ...row }) => ({ ...row, count: productCount }))} title="Your categories" one="category" noun={["product", "products"]} />
      <section>
        <h2 className="mb-2 text-2xl text-green">Photo for Shop All</h2>
        <CategoryPhotos pictures={[ALL_SNACKS]} help="The first round picture under “Snack categories”. It leads to all your snacks." />
      </section>
    </div>
  );
}

export function CategoryPhotosPage({ pictures }: { pictures: Picture[] }) {
  return (
    <div className="max-w-4xl">
      <TextLink href="/admin/menus">Menus</TextLink>
      <AdminTitle title="Category photos">
        <p>The pictures of the categories on your home page.</p>
      </AdminTitle>
      <CategoryPhotos
        pictures={pictures}
        help="Shown under “Shop by categories”. Without your photo, an event shows an example photo and the others a drawing."
      />
    </div>
  );
}

const SHOWN_WHEN = "Customers see the category as soon as you add it. Without your photo, it shows an example photo or a drawing.";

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
  const [photo, setPhoto] = useState("");
  const hasPhotos = path === "product-categories";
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
          add.mutate({ method: "POST", path: `/admin/${path}`, body: { name, sortOrder: last + 1, ...(hasPhotos && { isActive: true }), ...(photo && { photo }) } }, { onSuccess: () => { setName(""); setPhoto(""); } });
        }}
      >
        <TextField className="grow" label={`New ${one}`} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        {hasPhotos && (
          <div className="basis-full space-y-2">
            <PhotoField label="Its photo" folder="site" value={photo} onChange={setPhoto} />
            <p className="text-muted">{SHOWN_WHEN}</p>
          </div>
        )}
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
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                {row.photo && <Image src={row.photo} alt="" width={64} height={64} className="size-16 rounded-full object-cover" />}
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
                <DeleteButton name={row.name} path={`/admin/${path}/${row.id}`}>
                  {path === "courses" ? "Only an empty category can go, because every dish needs one." : row.count > 0 && `Its ${row.count === 1 ? noun[0] : noun[1]} will stay, without a category.`}
                </DeleteButton>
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
  const [photo, setPhoto] = useState(row.photo ?? "");
  const change = useRowChange(path);
  return (
    <form
      aria-label={`Change ${row.name}`}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate({ method: "PUT", path: `/admin/${path}/${row.id}`, body: { ...draft, sortOrder: Number(draft.sortOrder), ...(photo !== (row.photo ?? "") && { photo: photo || null }) } }, { onSuccess: onClose });
      }}
    >
      <div className="grid items-start gap-4 sm:grid-cols-[1fr_10rem]">
        <TextField label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Position" hint="Lowest first" inputMode="numeric" pattern="[0-9]+" required value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
      </div>
      {path === "product-categories" && <PhotoField label="Its photo" folder="site" value={photo} onChange={setPhoto} />}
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
