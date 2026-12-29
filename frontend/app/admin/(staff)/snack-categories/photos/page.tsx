import { CategoryPhotosPage } from "@/features/admin/categories-page";
import { getSnackCategories } from "@/features/snacks/api";
import { ALL_SNACKS, photoKey } from "@/features/snacks/category-cards";

export const metadata = { title: "Snack category photos" };

export default async function Page() {
  return <CategoryPhotosPage isForSnacks pictures={[ALL_SNACKS, ...(await getSnackCategories()).map(({ slug, name }) => ({ key: photoKey(slug), name }))]} />;
}
