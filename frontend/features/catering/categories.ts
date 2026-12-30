import { getDishes, getMenus, type Dish, type Menu } from "./api";
import { getSettings } from "@/features/settings/api";
import { allEvents, slugOf, suitsByCategory, type CateredEvent } from "./events";

export interface Category {
  slug: string;
  name: string;
  /** Its own dishes. Empty for a category of menus. */
  dishes: Dish[];
  menus: Menu[];
  event?: CateredEvent;
}

/** Whether it is a menu category of the owner, and not an event or a course. */
export const isMenuCategory = ({ dishes, event }: Category) => dishes.length === 0 && !event;

/** Kinds of event, the owner's other menu categories, then the courses. A category without a menu on sale is left out, but an event stays: it shows only menus of its own, and says so while it has none. */
export async function getCategories(): Promise<Category[]> {
  const [menus, dishes, settings] = await Promise.all([getMenus(), getDishes(), getSettings()]);
  const courses = [...Map.groupBy(dishes, (dish) => dish.course.slug)].map(([slug, own]) => ({
    slug,
    name: own[0]!.course.name,
    dishes: own,
    menus: menus.filter((menu) => menu.dishes.some((dish) => dish.course.slug === slug)),
  }));
  const kinds = allEvents(settings.events);
  const events = kinds.filter(({ isActive }) => isActive !== false).map((event) => {
    const suited = event.menus.flatMap((slug) => menus.filter((menu) => menu.slug === slug));
    const added = menus.filter((menu) => suitsByCategory(event, menu.category));
    const own = [...new Set([...added, ...suited])];
    const least = event.minGuests ?? 0;
    return { slug: event.slug, name: event.name, dishes: [], menus: own.map((menu) => ({ ...menu, minGuests: Math.min(Math.max(menu.minGuests, least), menu.maxGuests) })), event };
  });
  const taken = new Set([...events, ...courses].map(({ slug }) => slug));
  // Also of a hidden one: its category must not come back by itself.
  const isEvent = (name: string) => kinds.some((event) => suitsByCategory(event, name));
  const others = [...Map.groupBy(menus.filter((menu) => menu.category && !isEvent(menu.category)), (menu) => menu.category!)].map(([name, own]) => {
    let slug = slugOf(name);
    while (taken.has(slug)) slug += "-menus";
    taken.add(slug);
    return { slug, name, dishes: [], menus: own };
  });
  const isOnSale = ({ menus }: Category) => menus.length > 0;
  return [...events, ...others.filter(isOnSale), ...courses.filter(isOnSale)];
}
