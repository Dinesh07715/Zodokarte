import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/button-link";
import { rupees } from "@/lib/format";
import { bookPath } from "@/lib/navigation";
import { SLOT_NAMES, SLOTS } from "@/features/booking/api";
import type { Menu } from "./api";
import { LeafMeal } from "./leaf-meal";

const inWords = (words: string[]) => new Intl.ListFormat("en").format(words);

export function MenuPicture({ menu, sizes, preload }: { menu: Menu; sizes: string; preload?: boolean }) {
  if (menu.image) {
    return <Image src={menu.image.url} alt={menu.image.alt} fill sizes={sizes} preload={preload} className="object-cover" />;
  }
  return <LeafMeal dishes={menu.dishes} label={`Drawing of the ${menu.name} served on a banana leaf`} className="absolute inset-0 size-full p-4" />;
}

/** `event`: the kind of event it was found under, which can have its own minimum of guests. */
export function MenuCard({ menu, heading: Heading = "h3", event }: { menu: Menu; heading?: "h2" | "h3"; event?: string }) {
  const page = `/catering/${menu.slug}${event ? `?${new URLSearchParams({ event })}` : ""}`;
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-line bg-white">
      <div className="relative aspect-[11/6] bg-sand">
        <MenuPicture menu={menu} sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" />
      </div>
      <div className="flex grow flex-col p-6">
        <Heading className="text-2xl text-green">
          <Link href={page} className="hover:underline">
            {menu.name}
          </Link>
        </Heading>
        <p className="mt-1">
          <strong className="text-xl font-semibold text-terracotta">{rupees(menu.pricePerPerson)}</strong> per person, minimum {menu.minGuests} guests
        </p>
        {menu.meals.length < SLOTS.length && <p className="mt-1 font-medium">{`For ${inWords(menu.meals.map((meal) => SLOT_NAMES[meal].toLowerCase()))}`}</p>}
        {menu.category && <p className="mt-1 text-muted">{menu.category}</p>}
        {menu.description && <p className="mt-3 text-muted">{menu.description}</p>}
        <div className="mt-auto grid grid-cols-2 gap-3 pt-6">
          <ButtonLink href={page} variant="secondary" className="px-3">
            View Menu<span className="sr-only">: {menu.name}</span>
          </ButtonLink>
          <ButtonLink href={bookPath(menu.slug, event)} className="px-3">
            Book Now<span className="sr-only">: {menu.name}</span>
          </ButtonLink>
        </div>
      </div>
    </article>
  );
}

export function MenuGrid({ menus, heading, event }: { menus: Menu[]; heading?: "h2" | "h3"; event?: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {menus.map((menu) => (
        <MenuCard key={menu.slug} menu={menu} heading={heading} event={event} />
      ))}
    </div>
  );
}
