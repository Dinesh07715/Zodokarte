import { MenuPage } from "@/features/admin/menus-page";

export const metadata = { title: "Menu changes" };

export default function Page({ params }: PageProps<"/admin/menus/[slug]">) {
  return <MenuPage params={params} />;
}
