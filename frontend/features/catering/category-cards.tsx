import { CookingPot, UtensilsCrossed } from "lucide-react";
import { CategoryCard, CategoryPhoto } from "@/components/category-card";
import { TextLink } from "@/components/section";
import { rupees } from "@/lib/format";
import { getSettings } from "@/features/settings/api";
import { getDishes } from "./api";
import { getCategories, isForMenus } from "./categories";
import { eventPhoto, OWN_MENU_CARD } from "./events";
import { LeafMeal } from "./leaf-meal";

/** One card for each kind of event and each menu category of the owner, then a wide one for a menu of one's own. */
export async function CategoryCards({ except }: { except?: string }) {
  const [all, dishes, { categoryPhotos }] = await Promise.all([getCategories(), getDishes(), getSettings()]);
  const categories = all.filter((category) => isForMenus(category) && category.slug !== except);
  const ownPhoto = categoryPhotos[OWN_MENU_CARD.key];
  // One dish of each course, to show that all of them can be chosen.
  const variety = [...new Map(dishes.map((dish) => [dish.course.slug, dish])).values()];
  return (
    <>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map(({ slug, name, event, menus }) => {
          const photo = event ? eventPhoto(event, categoryPhotos) : photoOf(categoryPhotos[slug] ?? menus.find((menu) => menu.image)?.image?.url);
          return (
            <CategoryCard
              key={slug}
              icon={event?.icon ?? UtensilsCrossed}
              name={name}
              text={event?.text}
              contents={menus.slice(0, 4).map((menu) => ({ key: menu.slug, text: `${menu.name}, ${rupees(menu.pricePerPerson)} per person` }))}
              href={`/categories/${slug}`}
              link={<>See menus<span className="sr-only"> for {name.toLowerCase()}</span></>}
              picture={photo ? <CategoryPhoto {...photo} /> : <LeafMeal dishes={menus[0]!.dishes} label={`Drawing of the ${menus[0]!.name} served on a banana leaf`} className="size-full" />}
            />
          );
        })}
        <CategoryCard
          isWide
          icon={CookingPot}
          name={OWN_MENU_CARD.name}
          text="Choose every dish yourself. We check your list and tell you the price before you pay."
          href="/catering/make-your-own"
          link="Choose your dishes"
          picture={ownPhoto ? <CategoryPhoto src={ownPhoto} alt="" /> : <LeafMeal dishes={variety} label="Drawing of many dishes on a banana leaf" className="size-full" />}
        />
      </ul>
      {categories.some(({ slug, event }) => event && !categoryPhotos[slug]) && (
        <p className="mt-6 text-muted">
          Some photos are examples, not our own events. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
    </>
  );
}

const photoOf = (src?: string) => (src ? { src, alt: "" } : null);
