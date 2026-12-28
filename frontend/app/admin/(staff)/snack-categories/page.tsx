import { SnackCategoriesPage } from "@/features/admin/categories-page";
import { getCategoryTiles, isSnackTile } from "@/features/catering/category-tiles";

export const metadata = { title: "Snack categories" };

export default async function Page() {
  return <SnackCategoriesPage pictures={(await getCategoryTiles()).filter(isSnackTile).map(({ key, name }) => ({ key, name }))} />;
}
