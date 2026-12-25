import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { apiGet, ApiError } from "@/lib/api";
import { category, product, productDetail, zone, type Category, type DeliveryZone, type Product, type ProductDetail } from "./schemas";

export async function getProducts({ featured }: { featured?: boolean } = {}): Promise<Product[]> {
  "use cache";
  cacheLife("content");
  cacheTag("products");
  return apiGet(featured ? "/snacks/products?featured=true" : "/snacks/products", z.array(product));
}

/** `null` when the product does not exist or is not on sale. */
export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("content");
  cacheTag("products");
  try {
    return await apiGet(`/snacks/products/${encodeURIComponent(slug)}`, productDetail);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function getSnackCategories(): Promise<Category[]> {
  "use cache";
  cacheLife("content");
  cacheTag("products");
  return apiGet("/snacks/categories", z.array(category));
}

export async function getDeliveryZones(): Promise<DeliveryZone[]> {
  "use cache";
  cacheLife("content");
  cacheTag("delivery-zones");
  return apiGet("/delivery/zones", z.array(zone));
}
