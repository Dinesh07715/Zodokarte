import type { MetadataRoute } from "next";
import { getMenus } from "@/features/catering/api";
import { getCategories } from "@/features/catering/categories";
import { getSettings } from "@/features/settings/api";
import { getProducts } from "@/features/snacks/api";
import { env } from "@/lib/env";

/** Only pages that may be listed: menus and snacks on sale, and policies once their text is written. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [menus, categories, products, settings] = await Promise.all([getMenus(), getCategories(), getProducts(), getSettings()]);
  const paths = [
    "/",
    "/catering",
    ...menus.map((menu) => `/catering/${menu.slug}`),
    "/catering/make-your-own",
    ...categories.map((category) => `/categories/${encodeURIComponent(category.slug)}`),
    "/snacks",
    ...products.map((product) => `/snacks/${product.slug}`),
    ...(settings.showTodaysMenu ? ["/today-menu"] : []),
    "/reviews",
    "/track",
    "/about",
    "/contact",
    ...(settings.privacyPolicy ? ["/privacy-policy"] : []),
    ...(settings.terms ? ["/terms"] : []),
    ...(settings.cancellationPolicy || settings.snackPolicy ? ["/refund-policy"] : []),
  ];
  return paths.map((path) => ({ url: env.NEXT_PUBLIC_SITE_URL + path }));
}
