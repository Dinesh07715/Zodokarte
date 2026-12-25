import type { MetadataRoute } from "next";
import { getMenus } from "@/features/catering/api";
import { env } from "@/lib/env";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const menus = await getMenus();
  const paths = ["/", "/catering", ...menus.map((menu) => `/catering/${menu.slug}`), "/snacks", "/today-menu", "/about", "/contact"];
  return paths.map((path) => ({ url: env.NEXT_PUBLIC_SITE_URL + path }));
}
