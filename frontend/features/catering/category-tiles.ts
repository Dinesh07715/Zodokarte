import { getSettings } from "@/features/settings/api";
import { getProducts, getSnackCategories } from "@/features/snacks/api";
import type { Dish } from "./api";
import { getCategories, type Category } from "./categories";

export interface CategoryTile {
  /** Under this the owner's photograph is kept, so it must stay the same. */
  key: string;
  href: string;
  name: string;
  photoUrl?: string;
  /** What is drawn without a photograph. */
  dishes: Dish[];
  isNew?: boolean;
}

const photoOf = ({ dishes, menus }: Category) => (dishes.length > 0 ? dishes : menus).find((one) => one.image)?.image?.url;
/** Snacks have no courses. They are drawn as what they mostly are: fried. */
const SNACK: Dish = { name: "Snack", description: null, image: null, course: { slug: "starters", name: "" }, rotatesDaily: false };

/** The round pictures. Kinds of event have cards of their own. */
export async function getCategoryTiles(): Promise<CategoryTile[]> {
  const [all, snackCategories, snacks, { categoryPhotos }] = await Promise.all([getCategories(), getSnackCategories(), getProducts(), getSettings()]);
  const categories = all.filter((category) => !category.event);
  const tiles: CategoryTile[] = [
    { key: "all-menus", href: "/catering", name: "All menus", dishes: categories.flatMap((c) => c.dishes.slice(0, 1)).filter((d) => ["rice", "curries", "sweets"].includes(d.course.slug)) },
    ...categories.map((c) => ({ key: c.slug, href: `/categories/${c.slug}`, name: c.name, photoUrl: photoOf(c), dishes: c.dishes.length > 0 ? c.dishes.slice(0, 1) : (c.menus[0]?.dishes ?? []) })),
    ...snackCategories
      .filter((c) => snacks.some((s) => s.category === c.name))
      .map((c) => ({ key: `snacks/${c.slug}`, href: `/snacks?category=${encodeURIComponent(c.slug)}`, name: c.name, photoUrl: snacks.find((s) => s.category === c.name && s.image)?.image?.url, dishes: [SNACK] })),
    { key: "make-your-own", href: "/catering/make-your-own", name: "Make your own menu", dishes: [], isNew: true },
  ];
  return tiles.map((tile) => ({ ...tile, photoUrl: categoryPhotos[tile.key] ?? tile.photoUrl }));
}
