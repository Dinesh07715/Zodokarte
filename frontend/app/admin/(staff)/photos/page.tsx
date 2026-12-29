import { PhotosPage } from "@/features/admin/photos-page";
import { getCategories, isForMenus } from "@/features/catering/categories";
import { allEvents, OWN_MENU_CARD } from "@/features/catering/events";
import { getSettings } from "@/features/settings/api";
import { getSnackCategories } from "@/features/snacks/api";

export const metadata = { title: "Photos" };

export default async function Page() {
  const [{ events }, categories, snacks] = await Promise.all([getSettings(), getCategories(), getSnackCategories()]);
  const shown = allEvents(events).filter(({ isDeleted }) => !isDeleted);
  const others = categories.filter((category) => isForMenus(category) && !category.event);
  return <PhotosPage catering={[...shown.map(({ slug, name, photo }) => ({ key: slug, name, example: photo })), ...others.map(({ slug, name }) => ({ key: slug, name })), OWN_MENU_CARD]} snacks={snacks} />;
}
