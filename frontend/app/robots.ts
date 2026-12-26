import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

/**
 * The cart, the account, signing in and the booking form are linked from every page, so they stay crawlable on purpose:
 * a crawler that is kept out cannot read their `noindex`, and may list the bare address. Only what nothing public links to is closed.
 */
const CLOSED = ["/admin", "/api/", "/checkout", "/my-bookings/", "/my-orders/"];

export default function robots(): MetadataRoute.Robots {
  // Where nothing may be listed, pages stay crawlable so that crawlers can see that.
  return { rules: { userAgent: "*", allow: "/", disallow: env.ALLOW_INDEXING ? CLOSED : [] }, sitemap: `${env.NEXT_PUBLIC_SITE_URL}/sitemap.xml` };
}
