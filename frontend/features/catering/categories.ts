import { getDishes, getMenus, type Dish, type Menu } from "./api";
import { getProducts } from "@/features/snacks/api";
import type { Product } from "@/features/snacks/schemas";
import { EVENTS, type CateredEvent } from "./events";

export interface Category {
  slug: string;
  name: string;
  /** Its own dishes. Empty for a category of menus. */
  dishes: Dish[];
  menus: Menu[];
  /** Snacks the owner put in the category of the same name. */
  products: Product[];
  event?: CateredEvent;
}

const slugOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "menus";

const sameName = (a: string, b: string) => slugOf(a) === slugOf(b);

/** Whether it is a kind of event or a menu category of the owner, and not a course. */
export const isForMenus = ({ dishes }: Category) => dishes.length === 0;

/** Kinds of event, the owner's other menu categories, then the courses. Only those that lead to a menu on sale. */
export async function getCategories(): Promise<Category[]> {
  const [menus, dishes, products] = await Promise.all([getMenus(), getDishes(), getProducts()]);
  const courses = [...Map.groupBy(dishes, (dish) => dish.course.slug)].map(([slug, own]) => ({
    slug,
    name: own[0]!.course.name,
    dishes: own,
    menus: menus.filter((menu) => menu.dishes.some((dish) => dish.course.slug === slug)),
  }));
  const events = EVENTS.map((event) => {
    const suited = event.menus.flatMap((slug) => menus.filter((menu) => menu.slug === slug));
    const added = menus.filter((menu) => menu.category && slugOf(menu.category) === event.slug);
    return { slug: event.slug, name: event.name, dishes: [], menus: [...new Set([...added, ...suited])], event };
  });
  const taken = new Set([...events, ...courses].map(({ slug }) => slug));
  const isEvent = (name: string) => events.some(({ slug }) => slug === slugOf(name));
  const others = [...Map.groupBy(menus.filter((menu) => menu.category && !isEvent(menu.category)), (menu) => menu.category!)].map(([name, own]) => {
    let slug = slugOf(name);
    while (taken.has(slug)) slug += "-menus";
    taken.add(slug);
    return { slug, name, dishes: [], menus: own };
  });
  return [...events, ...others, ...courses]
    .map((category) => ({ ...category, products: products.filter((product) => product.category && sameName(product.category, category.name)) }))
    .filter((category) => category.menus.length > 0);
}
