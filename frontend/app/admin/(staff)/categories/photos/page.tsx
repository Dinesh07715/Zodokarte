import { CategoryPhotosPage } from "@/features/admin/categories-page";
import { getCategoryTiles, isSnackTile } from "@/features/catering/category-tiles";
import { EVENTS } from "@/features/catering/events";

export const metadata = { title: "Category photos" };

export default async function Page() {
  const tiles = await getCategoryTiles();
  return <CategoryPhotosPage events={EVENTS.map(({ slug, name }) => ({ key: slug, name }))} dishes={tiles.filter((tile) => !isSnackTile(tile)).map(({ key, name }) => ({ key, name }))} />;
}
