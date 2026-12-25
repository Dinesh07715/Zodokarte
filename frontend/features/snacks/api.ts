import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { apiGet } from "@/lib/api";
import { imageSchema } from "@/lib/image";

const product = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.string().nullable(),
  image: imageSchema.nullable(),
  fromPrice: z.string(),
  packs: z.array(z.string()),
  inStock: z.boolean(),
});
export type Product = z.output<typeof product>;

const zone = z.object({
  name: z.string(),
  minKm: z.number(),
  maxKm: z.number().nullable(),
  allowedPackaging: z.array(z.enum(["FRESH", "TRAVEL_SAFE", "VACUUM_SEALED"])),
});
export type DeliveryZone = z.output<typeof zone>;

export async function getProducts({ featured }: { featured?: boolean } = {}): Promise<Product[]> {
  "use cache";
  cacheLife("content");
  cacheTag("products");
  return apiGet(featured ? "/snacks/products?featured=true" : "/snacks/products", z.array(product));
}

export async function getDeliveryZones(): Promise<DeliveryZone[]> {
  "use cache";
  cacheLife("content");
  cacheTag("delivery-zones");
  return apiGet("/delivery/zones", z.array(zone));
}
