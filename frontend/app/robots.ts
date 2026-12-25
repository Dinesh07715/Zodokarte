import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  // Before launch, pages stay crawlable so that crawlers can see their `noindex` tag.
  return { rules: { userAgent: "*", allow: "/", disallow: env.ALLOW_INDEXING ? ["/admin", "/api/"] : [] }, sitemap: `${env.NEXT_PUBLIC_SITE_URL}/sitemap.xml` };
}
