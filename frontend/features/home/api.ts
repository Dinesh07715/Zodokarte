import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { apiGet } from "@/lib/api";

const review = z.object({ id: z.string(), authorName: z.string(), rating: z.number().nullable(), body: z.string() });

export type Review = z.output<typeof review>;

/** All of them, newest first. */
export async function getReviews() {
  "use cache";
  cacheLife("content");
  cacheTag("reviews");
  // An older API only knows the newest six.
  return apiGet("/reviews", z.array(review)).catch(() => apiGet("/reviews/featured", z.array(review)));
}

export async function getFeaturedReviews() {
  "use cache";
  cacheLife("content");
  cacheTag("reviews");
  return apiGet("/reviews/featured", z.array(review));
}
