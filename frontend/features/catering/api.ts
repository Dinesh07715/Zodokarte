import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { ApiError, apiGet } from "@/lib/api";
import { SLOTS } from "@/features/booking/api";
import { imageSchema } from "@/lib/image";

const dish = z.object({
  name: z.string(),
  description: z.string().nullable(),
  image: imageSchema.nullable(),
  course: z.object({ slug: z.string(), name: z.string() }),
  /** Stands for whatever the kitchen cooks that day. */
  rotatesDaily: z.boolean(),
});
export type Dish = z.output<typeof dish>;

const menu = z.object({
  slug: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  description: z.string().nullable(),
  pricePerPerson: z.string(),
  minGuests: z.number(),
  maxGuests: z.number(),
  meals: z.array(z.enum(SLOTS)).default(["LUNCH", "DINNER"]),
  image: imageSchema.nullable(),
  dishes: z.array(dish),
});
export type Menu = z.output<typeof menu>;

const dailyMenu = z.object({
  date: z.iso.date(),
  isPublished: z.boolean(),
  note: z.string().nullable(),
  dishes: z.array(dish.extend({ isAvailable: z.boolean() })),
});

export async function getMenus({ featured }: { featured?: boolean } = {}): Promise<Menu[]> {
  "use cache";
  cacheLife("content");
  cacheTag("menus");
  return apiGet(featured ? "/catering/menus?featured=true" : "/catering/menus", z.array(menu));
}

/** `null` when the menu does not exist or is no longer on sale. */
export async function getMenu(slug: string): Promise<Menu | null> {
  "use cache";
  cacheLife("content");
  cacheTag("menus");
  try {
    return await apiGet(`/catering/menus/${encodeURIComponent(slug)}`, menu);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function getPopularDishes(): Promise<Dish[]> {
  "use cache";
  cacheLife("content");
  cacheTag("menus");
  return apiGet("/catering/dishes?featured=true", z.array(dish));
}

/** Everything the kitchen cooks, in course order. */
export async function getDishes(): Promise<Dish[]> {
  "use cache";
  cacheLife("content");
  cacheTag("menus");
  return apiGet("/catering/dishes", z.array(dish));
}

export async function getTodaysMenu() {
  "use cache: remote"; // Shared between server instances: this is read at request time.
  cacheLife("minutes");
  cacheTag("daily-menu");
  return apiGet("/catering/daily-menu/today", dailyMenu);
}

export const hasBreakfast = (menus: Menu[]) => menus.some((m) => m.meals.includes("BREAKFAST"));
/** The notice of the meals on sale: one, or both where they differ. */
export function noticeText(menus: Menu[], { noticeHours, breakfastNoticeHours }: { noticeHours: number; breakfastNoticeHours: number }): string {
  if (!hasBreakfast(menus) || breakfastNoticeHours === noticeHours) return `${noticeHours} hours ahead`;
  const onlyBreakfast = menus.every((m) => m.meals.every((meal) => meal === "BREAKFAST"));
  return onlyBreakfast ? `${breakfastNoticeHours} hours ahead` : `${noticeHours} hours ahead, breakfast ${breakfastNoticeHours} hours`;
}

/** Groups dishes that arrive in course order. */
export function byCourse<T extends Dish>(dishes: T[]): { name: string; dishes: T[] }[] {
  const groups = Map.groupBy(dishes, (d) => d.course.name);
  return [...groups].map(([name, group]) => ({ name, dishes: group }));
}
