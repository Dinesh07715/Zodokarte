import { CategoryPhotosPage } from "@/features/admin/categories-page";
import { getCategories, isForMenus } from "@/features/catering/categories";
import { EVENTS, OWN_MENU_CARD } from "@/features/catering/events";

export const metadata = { title: "Category photos" };

export default async function Page() {
  const others = (await getCategories()).filter((category) => isForMenus(category) && !category.event);
  return <CategoryPhotosPage pictures={[...[...EVENTS, ...others].map(({ slug, name }) => ({ key: slug, name })), OWN_MENU_CARD]} />;
}
