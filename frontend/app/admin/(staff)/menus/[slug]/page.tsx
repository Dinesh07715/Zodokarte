import { MenuPage } from "@/features/admin/menus-page";

export const metadata = { title: "Menu" };

export default function Page({ params }: PageProps<"/admin/menus/[slug]">) {
  return <MenuPage params={params} />;
}
