import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { apiGet } from "@/lib/api";

const review = z.object({ id: z.string(), authorName: z.string(), rating: z.number().nullable(), body: z.string() });

export async function getFeaturedReviews() {
  "use cache";
  cacheLife("content");
  cacheTag("reviews");
  return apiGet("/reviews/featured", z.array(review));
}
