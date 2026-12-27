import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { PACKAGINGS } from "@/features/snacks/schemas";
import { request } from "@/lib/browser-api";
import { useSharedQuery } from "@/lib/use-shared-query";
import { imageSchema } from "@/lib/image";

const cart = z.object({
  isOpen: z.boolean(),
  items: z.array(
    z.object({
      variantId: z.string(),
      productSlug: z.string(),
      name: z.string(),
      pack: z.string(),
      image: imageSchema.nullable(),
      unitPrice: z.string(),
      quantity: z.number(),
      lineTotal: z.string(),
      available: z.number(),
      problem: z.enum(["UNAVAILABLE", "OUT_OF_STOCK", "NOT_ENOUGH_STOCK", "CANNOT_TRAVEL"]).nullable(),
    }),
  ),
  itemCount: z.number(),
  subtotal: z.string(),
  delivery: z
    .object({
      pincode: z.string(),
      placeId: z.string().nullable(),
      status: z.enum(["READY", "DISTANCE_UNKNOWN", "OUT_OF_RANGE", "NOT_CONFIGURED"]),
      // Older answers of the API have no points.
      latitude: z.number().nullish(),
      longitude: z.number().nullish(),
      isTemporary: z.boolean().default(false),
      distanceKm: z.number().nullable(),
      allowedPackaging: z.array(z.enum(PACKAGINGS)),
      charge: z.string().nullable(),
      freeAbove: z.string().nullable(),
      minOrder: z.string().nullable(),
      shortBy: z.string(),
    })
    .nullable(),
  total: z.string(),
  canCheckout: z.boolean(),
});
export type Cart = z.output<typeof cart>;
export type CartItem = Cart["items"][number];

const KEY = ["cart"];
export const useCart = () => useSharedQuery({ queryKey: KEY, queryFn: () => request(cart, "GET", "/cart"), staleTime: 30_000 });

type Change = { type: "add" | "set"; variantId: string; quantity: number } | { type: "pincode"; pincode: string; placeId?: string; latitude?: number; longitude?: number };

/** Every change is answered with the whole cart, priced by the server. */
export function useCartChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: Change) => {
      // An older answer must not overwrite the newer one.
      await queryClient.cancelQueries({ queryKey: KEY });
      if (change.type === "pincode") return request(cart, "PUT", "/cart/pincode", { pincode: change.pincode, placeId: change.placeId, latitude: change.latitude, longitude: change.longitude });
      if (change.type === "add") return request(cart, "POST", "/cart/items", { variantId: change.variantId, quantity: change.quantity });
      return request(cart, "PUT", `/cart/items/${change.variantId}`, { quantity: change.quantity });
    },
    // One after the other, so that the last answer is also the latest state.
    scope: { id: "cart" },
    onSuccess: (updated) => queryClient.setQueryData(KEY, updated),
    onError: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/** Fills the cart from an earlier order, and goes there unless something could not be added. */
export function useReorder(orderNumber: string) {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => request(z.object({ cart, skipped: z.array(z.string()) }), "POST", "/cart/reorder", { orderNumber }),
    scope: { id: "cart" },
    onSuccess: (answer) => {
      queryClient.setQueryData(KEY, answer.cart);
      if (answer.skipped.length === 0) router.push("/cart");
    },
  });
}
