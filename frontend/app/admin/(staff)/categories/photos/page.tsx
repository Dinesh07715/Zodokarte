import { CategoryPhotosPage } from "@/features/admin/categories-page";
import { getCategories, isForMenus } from "@/features/catering/categories";
import { allEvents, OWN_MENU_CARD } from "@/features/catering/events";
import { getSettings } from "@/features/settings/api";

export const metadata = { title: "Category photos" };

export default async function Page() {
  const { events } = await getSettings();
  const others = (await getCategories()).filter((category) => isForMenus(category) && !category.event);
  return <CategoryPhotosPage pictures={[...[...allEvents(events).filter(({ isDeleted }) => !isDeleted), ...others].map(({ slug, name }) => ({ key: slug, name })), OWN_MENU_CARD]} />;
}
