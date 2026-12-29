"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { z } from "zod";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { ALL_SNACKS_PHOTO, examplePhoto, exampleProductPhoto } from "@/features/snacks/example-photos";
import { ALL_SNACKS, photoKey } from "@/features/snacks/photo-keys";
import { request } from "@/lib/browser-api";
import { AdminTitle } from "./admin-shell";
import { adminDishes, adminMenu, adminProduct, menuList, requestChange, type AdminDish, type AdminProduct } from "./api";
import { CategoryPhotos, type Picture } from "./category-photos";
import { useDishes } from "./dishes-page";
import { PhotoCard, type PhotoCardProps } from "./photo-card";
import { PhotoSettings } from "./settings-page";

const PARTS = [
  ["home", "Home page and logo"],
  ["catering-categories", "Events and catering categories"],
  ["snack-categories", "Snack categories"],
  ["menus", "Menus"],
  ["dishes", "Catering products"],
  ["snacks", "Snacks"],
] as const;

/** Every picture that customers see, in one place. `catering` and `snacks`: the pictures of the categories. */
export function PhotosPage({ catering, snacks }: { catering: Picture[]; snacks: { slug: string; name: string }[] }) {
  const menus = useQuery({ queryKey: ["admin", "menus"], queryFn: () => request(menuList, "GET", "/admin/menus") });
  const dishes = useDishes();
  const products = useQuery({ queryKey: ["admin", "products"], queryFn: () => request(z.array(adminProduct), "GET", "/admin/products") });
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Photos">
        <p>Every picture on your website. Choose a photograph, then press Save.</p>
      </AdminTitle>
      <nav aria-label="Parts of this page" className="mb-10">
        <ul className="flex flex-wrap gap-x-6">
          {PARTS.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-12 items-center font-semibold text-green underline underline-offset-4">{title}</a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-14">
        <Part id="home">
          <PhotoSettings />
        </Part>
        <Part id="catering-categories">
          <CategoryPhotos pictures={catering} help="Shown under “Shop by categories”. Without a photo, the website draws a meal." />
        </Part>
        <Part id="snack-categories">
          <CategoryPhotos pictures={[{ ...ALL_SNACKS, example: ALL_SNACKS_PHOTO }, ...snacks.map(({ slug, name }) => ({ key: photoKey(slug), name, example: examplePhoto(name) }))]} help="The round pictures under “Snack categories”." />
        </Part>
        <Part id="menus">
          <Cards query={menus} label="menus" cards={menus.data?.map(({ slug, name, imageUrl }) => ({ id: slug, name, folder: "menus", current: imageUrl ?? "", onSave: (url) => saveMenuPhoto(slug, url) }))} />
        </Part>
        <Part id="dishes">
          <Cards query={dishes} label="catering products" cards={dishes.data?.map((dish) => ({ id: dish.id, name: dish.name, folder: "dishes", current: dish.imageUrl ?? "", onSave: (url) => saveDishPhoto(dish, url) }))} />
        </Part>
        <Part id="snacks">
          <Cards query={products} label="snacks" cards={products.data?.map((product) => ({ id: product.id, name: product.name, folder: "products", current: product.images[0]?.url ?? "", example: exampleProductPhoto(product.name), onSave: (url) => saveProductPhoto(product, url) }))} />
        </Part>
      </div>
    </div>
  );
}

const Part = ({ id, children }: { id: (typeof PARTS)[number][0]; children: ReactNode }) => (
  <section id={id} className="scroll-mt-24">
    <h2 className="mb-2 text-2xl text-green">{PARTS.find(([part]) => part === id)![1]}</h2>
    {children}
  </section>
);

function Cards({ query, label, cards }: { query: UseQueryResult<unknown>; label: string; cards?: (PhotoCardProps & { id: string })[] }) {
  return (
    <>
      <LoadState query={query} label={label}>
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      {cards?.length === 0 && <p className="text-lg">None yet.</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {cards?.map(({ id, ...card }) => (
          <PhotoCard key={`${id} ${card.current}`} {...card} />
        ))}
      </ul>
    </>
  );
}

/** The API saves a menu as a whole, so everything else is sent as it is by now. */
async function saveMenuPhoto(slug: string, url: string) {
  const path = `/admin/menus/${encodeURIComponent(slug)}` as const;
  const { name, description, categoryId, pricePerPerson, minGuests, maxGuests, isFeatured, sortOrder } = await request(adminMenu, "GET", path);
  return requestChange(adminMenu, "PUT", path, { name, description: description ?? undefined, categoryId, pricePerPerson, minGuests, maxGuests, isFeatured, sortOrder, imageUrl: url || null });
}

async function saveDishPhoto({ id }: AdminDish, url: string) {
  const dish = (await request(adminDishes, "GET", "/admin/dishes")).find((one) => one.id === id);
  if (!dish) throw new Error("This product has been deleted.");
  const { name, description, categoryId, isPremium, isFeatured, rotatesDaily, isActive } = dish;
  return requestChange(adminDishes, "PUT", `/admin/dishes/${id}`, { name, description, categoryId, isPremium, isFeatured, rotatesDaily, isActive, imageUrl: url || null });
}

/** The first photo is the one on the cards. Any others are on the page of the product. */
function saveProductPhoto({ id, name, images: [first] }: AdminProduct, url: string) {
  const path = `/admin/products/${id}/images` as const;
  if (!url) return requestChange(adminProduct, "DELETE", `${path}/${first!.id}`);
  return requestChange(adminProduct, "POST", path, { url, alt: name, replaces: first?.id });
}
