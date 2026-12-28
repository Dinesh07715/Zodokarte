import { CategoriesPage } from "@/features/admin/categories-page";
import { getCategoryTiles } from "@/features/catering/category-tiles";
import { EVENTS } from "@/features/catering/events";

export const metadata = { title: "Categories" };

export default async function Page() {
  const tiles = await getCategoryTiles();
  return <CategoriesPage pictures={{ events: EVENTS.map(({ slug, name }) => ({ key: slug, name })), tiles: tiles.map(({ key, name }) => ({ key, name })) }} />;
}
