import { z } from "zod";
import { imageSchema } from "@/lib/image";

export const PACKAGINGS = ["FRESH", "TRAVEL_SAFE", "VACUUM_SEALED"] as const;
export type Packaging = (typeof PACKAGINGS)[number];
export const PACKAGING_NAMES: Record<Packaging, string> = { FRESH: "Fresh", TRAVEL_SAFE: "Travel-safe box", VACUUM_SEALED: "Vacuum-packed" };

const pack = z.object({ id: z.string(), label: z.string(), price: z.string(), inStock: z.boolean() });
export type Pack = z.output<typeof pack>;

export const product = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.string().nullable(),
  image: imageSchema.nullable(),
  fromPrice: z.string(),
  packs: z.array(z.string()),
  inStock: z.boolean(),
  packaging: z.array(z.enum(PACKAGINGS)),
  // An older API sends them only with a single product.
  variants: z.array(pack).default([]),
});
export type Product = z.output<typeof product>;

export const productDetail = product.extend({
  ingredients: z.string().nullable(),
  images: z.array(imageSchema),
});
export type ProductDetail = z.output<typeof productDetail>;

export const category = z.object({ slug: z.string(), name: z.string() });
export type Category = z.output<typeof category>;

export const zone = z.object({
  name: z.string(),
  minKm: z.number(),
  maxKm: z.number().nullable(),
  allowedPackaging: z.array(z.enum(PACKAGINGS)),
});
export type DeliveryZone = z.output<typeof zone>;

export const distance = ({ minKm, maxKm }: Pick<DeliveryZone, "minKm" | "maxKm">) =>
  maxKm === null ? `Beyond ${minKm} km` : minKm === 0 ? `Within ${maxKm} km` : `${minKm} to ${maxKm} km`;

/** How far a product can go, from the owner's delivery zones (nearest first). */
export function reach(packaging: Packaging[], zones: DeliveryZone[]): string {
  const furthest = zones.findLast((z) => z.allowedPackaging.some((kind) => packaging.includes(kind)));
  if (!furthest) return "Not delivered at the moment";
  return furthest.maxKm === null ? "Travels any distance" : `Delivered within ${furthest.maxKm} km`;
}
