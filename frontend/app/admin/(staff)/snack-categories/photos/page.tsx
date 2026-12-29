import { CategoryPhotosPage } from "@/features/admin/categories-page";
import { getSnackCategories } from "@/features/snacks/api";
import { photoKey } from "@/features/snacks/category-cards";

export const metadata = { title: "Snack category photos" };

export default async function Page() {
  return <CategoryPhotosPage isForSnacks pictures={(await getSnackCategories()).map(({ slug, name }) => ({ key: photoKey(slug), name }))} />;
}
