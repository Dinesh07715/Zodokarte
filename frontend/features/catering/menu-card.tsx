import { SlidersHorizontal } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/button-link";
import { rupees } from "@/lib/format";
import type { Menu } from "./api";
import { LeafMeal } from "./leaf-meal";

export function MenuPicture({ menu, sizes, preload }: { menu: Menu; sizes: string; preload?: boolean }) {
  if (menu.image) {
    return <Image src={menu.image.url} alt={menu.image.alt} fill sizes={sizes} preload={preload} className="object-cover" />;
  }
  return <LeafMeal dishes={menu.dishes} label={`Drawing of the ${menu.name} served on a banana leaf`} className="absolute inset-0 size-full p-4" />;
}

export function MenuCard({ menu, heading: Heading = "h3" }: { menu: Menu; heading?: "h2" | "h3" }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-line bg-white">
      <div className="relative aspect-[11/6] bg-sand">
        <MenuPicture menu={menu} sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" />
      </div>
      <div className="flex grow flex-col p-6">
        <Heading className="text-2xl text-green">
          <Link href={`/catering/${menu.slug}`} className="hover:underline">
            {menu.name}
          </Link>
        </Heading>
        <p className="mt-1">
          <strong className="text-xl font-semibold text-terracotta">{rupees(menu.pricePerPerson)}</strong> per person, minimum {menu.minGuests} guests
        </p>
        {menu.meals.includes("BREAKFAST") && <p className="mt-1 font-medium">{menu.meals.length > 1 ? "Also for breakfast" : "For breakfast"}</p>}
        {menu.category && <p className="mt-1 text-muted">{menu.category}</p>}
        {menu.description && <p className="mt-3 text-muted">{menu.description}</p>}
        <div className="mt-auto grid grid-cols-2 gap-3 pt-6">
          <ButtonLink href={`/catering/${menu.slug}`} variant="secondary" className="px-3">
            View Menu<span className="sr-only">: {menu.name}</span>
          </ButtonLink>
          <ButtonLink href={`/catering/book?menu=${menu.slug}`} className="px-3">
            Book Now<span className="sr-only">: {menu.name}</span>
          </ButtonLink>
          {menu.dishes.length > 0 && (
            <ButtonLink href={`/catering/${menu.slug}/customise`} variant="secondary" className="col-span-2 px-3">
              <SlidersHorizontal aria-hidden size={18} /> Customise Menu<span className="sr-only">: {menu.name}</span>
            </ButtonLink>
          )}
        </div>
      </div>
    </article>
  );
}

export function MenuGrid({ menus, heading }: { menus: Menu[]; heading?: "h2" | "h3" }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {menus.map((menu) => (
        <MenuCard key={menu.slug} menu={menu} heading={heading} />
      ))}
    </div>
  );
}
