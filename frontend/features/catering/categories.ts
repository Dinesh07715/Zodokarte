import { getDishes, getMenus, type Dish, type Menu } from "./api";
import { getSettings } from "@/features/settings/api";
import { allEvents, slugOf, type CateredEvent } from "./events";

export interface Category {
  slug: string;
  name: string;
  /** Its own dishes. Empty for a category of menus. */
  dishes: Dish[];
  menus: Menu[];
  event?: CateredEvent;
}

/** Whether it is a kind of event or a menu category of the owner, and not a course. */
export const isForMenus = ({ dishes }: Category) => dishes.length === 0;

/** Kinds of event, the owner's other menu categories, then the courses. A category without a menu on sale is left out, but an event stays: a menu of one's own can be asked for. */
export async function getCategories(): Promise<Category[]> {
  const [menus, dishes, settings] = await Promise.all([getMenus(), getDishes(), getSettings()]);
  const courses = [...Map.groupBy(dishes, (dish) => dish.course.slug)].map(([slug, own]) => ({
    slug,
    name: own[0]!.course.name,
    dishes: own,
    menus: menus.filter((menu) => menu.dishes.some((dish) => dish.course.slug === slug)),
  }));
  const kinds = allEvents(settings.events);
  const isNamed = (event: CateredEvent, category: string) => [event.slug, slugOf(event.name)].includes(slugOf(category));
  const events = kinds.filter(({ isActive }) => isActive !== false).map((event) => {
    const suited = event.menus.flatMap((slug) => menus.filter((menu) => menu.slug === slug));
    const added = menus.filter((menu) => menu.category && isNamed(event, menu.category));
    const own = [...new Set([...added, ...suited])];
    // Without menus of its own, every menu suits it.
    const least = event.minGuests ?? 0;
    return { slug: event.slug, name: event.name, dishes: [], menus: (own.length > 0 ? own : menus).map((menu) => ({ ...menu, minGuests: Math.min(Math.max(menu.minGuests, least), menu.maxGuests) })), event };
  });
  const taken = new Set([...events, ...courses].map(({ slug }) => slug));
  // Also of a hidden one: its category must not come back by itself.
  const isEvent = (name: string) => kinds.some((event) => isNamed(event, name));
  const others = [...Map.groupBy(menus.filter((menu) => menu.category && !isEvent(menu.category)), (menu) => menu.category!)].map(([name, own]) => {
    let slug = slugOf(name);
    while (taken.has(slug)) slug += "-menus";
    taken.add(slug);
    return { slug, name, dishes: [], menus: own };
  });
  const isOnSale = ({ menus }: Category) => menus.length > 0;
  return [...events, ...others.filter(isOnSale), ...courses.filter(isOnSale)];
}
