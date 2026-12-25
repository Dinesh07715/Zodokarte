import type { MetadataRoute } from "next";
import { getMenus } from "@/features/catering/api";
import { getProducts } from "@/features/snacks/api";
import { env } from "@/lib/env";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [menus, products] = await Promise.all([getMenus(), getProducts()]);
  const paths = ["/", "/catering", ...menus.map((menu) => `/catering/${menu.slug}`), "/snacks", ...products.map((product) => `/snacks/${product.slug}`), "/today-menu", "/track", "/about", "/contact"];
  return paths.map((path) => ({ url: env.NEXT_PUBLIC_SITE_URL + path }));
}
