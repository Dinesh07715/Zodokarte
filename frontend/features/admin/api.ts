import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { booking, bookingSummary, SLOTS, STATUSES } from "@/features/booking/api";
import { order, ORDER_STATUSES, orderSummary } from "@/features/orders/api";
import { PACKAGINGS } from "@/features/snacks/schemas";
import { request } from "@/lib/browser-api";

export const settings = z.object({ values: z.record(z.string(), z.unknown()), isBookingOpen: z.boolean(), missingForBooking: z.array(z.string()), isOrderingOpen: z.boolean(), missingForOrdering: z.array(z.string()) });

export const bookingList = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  bookings: z.array(bookingSummary.extend({ contactName: z.string(), contactPhone: z.string() })),
});
export const adminBooking = booking.extend({
  nextStatuses: z.array(z.enum(STATUSES)),
  notes: z.array(z.object({ body: z.string(), author: z.string().nullable(), at: z.string() })),
});

export const ledger = z.object({
  date: z.iso.date(),
  slot: z.enum(SLOTS),
  isBlocked: z.boolean(),
  isHoliday: z.boolean(),
  reason: z.string().optional(),
  maxBookings: z.number().nullable(),
  maxGuests: z.number().nullable(),
  bookedCount: z.number(),
  bookedGuests: z.number(),
});
export type Ledger = z.output<typeof ledger>;

const menuSummary = z.object({ slug: z.string(), name: z.string(), isCustomizable: z.boolean(), optionCount: z.number() });
export const menuList = z.array(menuSummary);
export const adminMenu = menuSummary.extend({
  customizationMinGuests: z.number().nullable(),
  items: z.array(z.object({ id: z.string(), name: z.string(), course: z.string(), swaps: z.array(z.object({ id: z.string(), name: z.string(), extraPerPerson: z.string() })) })),
  addons: z.array(z.object({ id: z.string(), name: z.string(), chargeType: z.enum(["PER_PERSON", "FLAT"]), price: z.string(), onEveryMenu: z.boolean() })),
  dishes: z.array(z.object({ id: z.string(), name: z.string(), course: z.string() })),
});
export type AdminMenu = z.output<typeof adminMenu>;

export const orderList = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  orders: z.array(orderSummary.extend({ contactName: z.string(), contactPhone: z.string(), pincode: z.string() })),
});
export const adminOrder = order.extend({ nextStatuses: z.array(z.enum(ORDER_STATUSES)) });

export const adminCategories = z.array(z.object({ id: z.string(), name: z.string(), isActive: z.boolean(), sortOrder: z.number(), productCount: z.number() }));
export type AdminCategory = z.output<typeof adminCategories>[number];

const packaging = z.array(z.enum(PACKAGINGS));
export const adminProduct = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().optional(),
  ingredients: z.string().optional(),
  categoryId: z.string().nullable(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
  packaging,
  isFeatured: z.boolean(),
  sortOrder: z.number(),
  variants: z.array(z.object({ id: z.string(), label: z.string(), price: z.string(), isActive: z.boolean(), quantity: z.number(), reserved: z.number() })),
  images: z.array(z.object({ id: z.string(), url: z.url(), alt: z.string() })),
  missing: z.array(z.enum(["PACKAGING", "PACK"])),
});
export type AdminProduct = z.output<typeof adminProduct>;

const adminZone = z.object({
  id: z.string(),
  name: z.string(),
  minKm: z.number(),
  maxKm: z.number().nullable(),
  allowedPackaging: packaging,
  baseCharge: z.string().nullable(),
  perKmCharge: z.string(),
  freeAboveAmount: z.string().nullable(),
  minOrderAmount: z.string().nullable(),
  isActive: z.boolean(),
  isPending: z.boolean(),
});
export type AdminZone = z.output<typeof adminZone>;
export const adminDelivery = z.object({ zones: z.array(adminZone), pincodes: z.array(z.object({ pincode: z.string(), distanceKm: z.number(), note: z.string().optional() })) });

/** A change whose answer is the new state of the thing on screen under `queryKey`. */
export function useChange<T extends z.ZodType>(schema: T, queryKey: unknown[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { method: "POST" | "PUT" | "PATCH" | "DELETE"; path: `/${string}`; body?: unknown }) => request(schema, change.method, change.path, change.body),
    onSuccess: (updated) => queryClient.setQueryData<unknown>(queryKey, updated),
    // Someone else may have changed it first, so show what is true now.
    onError: () => void queryClient.invalidateQueries({ queryKey }),
  });
}
