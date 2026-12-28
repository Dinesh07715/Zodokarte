import { getDishes, getMenus, type Dish, type Menu } from "./api";

export interface Category {
  slug: string;
  name: string;
  /** Its own dishes. Empty for a category of menus. */
  dishes: Dish[];
  menus: Menu[];
}

const slugOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "menus";

/** The owner's menu categories, then the courses. Only those that lead to a menu on sale. */
export async function getCategories(): Promise<Category[]> {
  const [menus, dishes] = await Promise.all([getMenus(), getDishes()]);
  const courses = [...Map.groupBy(dishes, (dish) => dish.course.slug)].map(([slug, own]) => ({
    slug,
    name: own[0]!.course.name,
    dishes: own,
    menus: menus.filter((menu) => menu.dishes.some((dish) => dish.course.slug === slug)),
  }));
  const taken = new Set(courses.map(({ slug }) => slug));
  const occasions = [...Map.groupBy(menus.filter((menu) => menu.category), (menu) => menu.category!)].map(([name, own]) => {
    let slug = slugOf(name);
    while (taken.has(slug)) slug += "-menus";
    taken.add(slug);
    return { slug, name, dishes: [], menus: own };
  });
  return [...occasions, ...courses].filter((category) => category.menus.length > 0);
}
