import { ArrowRight, CookingPot, UtensilsCrossed, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { TextLink } from "@/components/section";
import { rupees } from "@/lib/format";
import { getSettings } from "@/features/settings/api";
import { getDishes, type Menu } from "./api";
import { getCategories, isMenuCategory } from "./categories";
import { eventPhoto, OWN_MENU_CARD } from "./events";
import { LeafMeal } from "./leaf-meal";

/** One card for each kind of event, then a wide one for a menu of one's own. */
export const EventCards = (props: { except?: string }) => <Cards {...props} kind="events" />;
/** One for each menu category of the owner. Events and menus stay apart. */
export const MenuCategoryCards = (props: { except?: string }) => <Cards {...props} kind="menus" />;

async function Cards({ except, kind }: { except?: string; kind: "events" | "menus" }) {
  const [all, dishes, { categoryPhotos }] = await Promise.all([getCategories(), getDishes(), getSettings()]);
  const categories = all.filter((category) => (kind === "events" ? category.event : isMenuCategory(category)) && category.slug !== except);
  const ownPhoto = categoryPhotos[OWN_MENU_CARD.key];
  // One dish of each course, to show that all of them can be chosen.
  const variety = [...new Map(dishes.map((dish) => [dish.course.slug, dish])).values()];
  return (
    <>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map(({ slug, name, event, menus }) => {
          const photo = event ? eventPhoto(event, categoryPhotos) : photoOf(categoryPhotos[slug] ?? menus.find((menu) => menu.image)?.image?.url);
          return (
            <Card
              key={slug}
              icon={event?.icon ?? UtensilsCrossed}
              name={name}
              text={event?.text || undefined}
              menus={menus}
              href={`/categories/${slug}`}
              link={<>See menus<span className="sr-only"> for {name.toLowerCase()}</span></>}
              picture={photo ? <Photo {...photo} /> : <LeafMeal dishes={menus[0]?.dishes ?? variety} label={menus[0] ? `Drawing of the ${menus[0].name} served on a banana leaf` : "Drawing of many dishes on a banana leaf"} className="size-full" />}
            />
          );
        })}
        {kind === "events" && <Card
          isWide
          icon={CookingPot}
          name={OWN_MENU_CARD.name}
          text="Choose every dish yourself. We check your list and tell you the price before you pay."
          href="/catering/make-your-own"
          link="Choose your dishes"
          picture={ownPhoto ? <Photo src={ownPhoto} alt="" /> : <LeafMeal dishes={variety} label="Drawing of many dishes on a banana leaf" className="size-full" />}
        />}
      </ul>
      {categories.some(({ slug, event }) => event?.photo && !categoryPhotos[slug]) && (
        <p className="mt-6 text-muted">
          Some photos are examples, not our own events. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
    </>
  );
}

const photoOf = (src?: string) => (src ? { src, alt: "" } : null);

function Photo(photo: NonNullable<ReturnType<typeof eventPhoto>>) {
  return <Image {...photo} alt={photo.alt} fill sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />;
}

function Card({ icon: Icon, name, text, menus, href, link, picture, isWide }: { icon: LucideIcon; name: string; text?: string; menus?: Menu[]; href: string; link: ReactNode; picture: ReactNode; isWide?: boolean }) {
  return (
    <li className={`group relative flex flex-col overflow-hidden rounded-lg border border-line bg-white ${isWide ? "sm:col-span-full sm:flex-row" : ""}`}>
      <div className={`relative aspect-[2/1] overflow-hidden bg-sand ${isWide ? "sm:w-1/2 sm:shrink-0" : ""}`}>
        {picture}
        <span className="absolute top-4 left-4 grid size-12 place-items-center rounded-md bg-green text-white">
          <Icon aria-hidden />
        </span>
      </div>
      <div className={`flex grow flex-col p-6 ${isWide ? "sm:justify-center sm:p-8" : ""}`}>
        <h3 className="text-2xl text-green">{name}</h3>
        {text && <p className="mt-2">{text}</p>}
        {!!menus?.length && (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-muted marker:text-terracotta">
            {menus.slice(0, 4).map((menu) => (
              <li key={menu.slug}>
                {menu.name}, {rupees(menu.pricePerPerson)} per person
              </li>
            ))}
          </ul>
        )}
        <div className={isWide ? "mt-6" : "mt-auto pt-6"}>
          {/* The whole card can be tapped. */}
          <Link href={href} className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-green px-5 font-semibold text-white after:absolute after:inset-0 group-hover:bg-charcoal">
            <span>{link}</span> <ArrowRight aria-hidden size={18} />
          </Link>
        </div>
      </div>
    </li>
  );
}
