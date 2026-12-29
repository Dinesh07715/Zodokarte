import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { booking, bookingSummary, SLOTS, STATUSES } from "@/features/booking/api";
import { order, ORDER_STATUSES, orderSummary } from "@/features/orders/api";
import { PACKAGINGS } from "@/features/snacks/schemas";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";

/** The role Staff may look at everything it sees and change nothing. The API refuses it as well. */
export const useMayChange = () => useSession().data?.user?.role !== "STAFF";

export const settings = z.object({ values: z.record(z.string(), z.unknown()), isBookingOpen: z.boolean(), missingForBooking: z.array(z.string()), isOrderingOpen: z.boolean(), missingForOrdering: z.array(z.string()) });

export const bookingList = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  bookings: z.array(bookingSummary.extend({ contactName: z.string(), contactPhone: z.string() })),
});
export const adminBooking = booking.extend({
  nextStatuses: z.array(z.enum(STATUSES)),
  distanceKm: z.number().nullish(),
  notes: z.array(z.object({ body: z.string(), author: z.string().nullable(), at: z.string() })),
});

export const ledger = z.object({
  date: z.iso.date(),
  /** Half a day: see HALVES. */
  slot: z.enum(["LUNCH", "DINNER"]),
  isBlocked: z.boolean(),
  isHoliday: z.boolean(),
  reason: z.string().optional(),
  maxBookings: z.number().nullable(),
  maxGuests: z.number().nullable(),
  bookedCount: z.number(),
  bookedGuests: z.number(),
});
export type Ledger = z.output<typeof ledger>;

const menuSummary = z.object({ slug: z.string(), name: z.string(), pricePerPerson: z.string(), isActive: z.boolean(), isFeatured: z.boolean(), /** Missing in older answers of the API. */ imageUrl: z.string().nullish(), dishCount: z.number(), /** Missing in older answers of the API. */ category: z.string().nullish() });
export const menuList = z.array(menuSummary);
export const adminMenu = menuSummary.extend({
  description: z.string().nullable(),
  categoryId: z.string().nullable(),
  minGuests: z.number(),
  /** Only from an API that offers tiffin. Another one refuses them when the menu is saved. */
  meals: z.array(z.enum(SLOTS)).optional(),
  maxGuests: z.number().nullable(),
  sortOrder: z.number(),
  imageAlt: z.string().nullable(),
  items: z.array(z.object({ id: z.string(), dishId: z.string(), isActive: z.boolean(), name: z.string(), course: z.string() })),
});
export type AdminMenu = z.output<typeof adminMenu>;

export const orderList = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  orders: z.array(orderSummary.extend({ contactName: z.string(), contactPhone: z.string(), pincode: z.string() })),
});
export const adminOrder = order.extend({ nextStatuses: z.array(z.enum(ORDER_STATUSES)), canEditDelivery: z.boolean() });

export const adminDishes = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().optional(),
    categoryId: z.string(),
    course: z.string(),
    isPremium: z.boolean(),
    isFeatured: z.boolean(),
    rotatesDaily: z.boolean(),
    isActive: z.boolean(),
    imageUrl: z.string().nullable(),
    menus: z.array(z.string()),
  }),
);
export type AdminDish = z.output<typeof adminDishes>[number];
/** Courses, or categories of menus. */
export const groups = z.array(z.object({ id: z.string(), name: z.string(), sortOrder: z.number(), count: z.number() }));
export type Group = z.output<typeof groups>[number];

const dailyMenu = z.object({
  date: z.iso.date(),
  isPublished: z.boolean(),
  note: z.string().optional(),
  items: z.array(z.object({ dishId: z.string(), isAvailable: z.boolean(), name: z.string(), course: z.string() })),
});
export const dailyMenus = z.object({ today: z.iso.date(), menus: z.array(dailyMenu) });
export type DailyMenu = z.output<typeof dailyMenu>;

const USER_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
const customerSummary = z.object({
  id: z.string(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  status: z.enum(USER_STATUSES),
  bookingCount: z.number(),
  orderCount: z.number(),
  since: z.string(),
});
export const customerList = z.object({ page: z.number(), pageSize: z.number(), total: z.number(), customers: z.array(customerSummary) });
export const adminCustomer = customerSummary.extend({ lastSignIn: z.string().nullable(), addresses: z.array(z.string()), bookings: z.array(bookingSummary), orders: z.array(orderSummary) });

export const STAFF_ROLES = ["STAFF", "ADMIN", "SUPER_ADMIN"] as const;
export const staffList = z.array(z.object({ id: z.string(), name: z.string().nullable(), email: z.string().nullable(), role: z.enum(STAFF_ROLES), status: z.enum(USER_STATUSES), lastSignIn: z.string().nullable() }));
export type StaffMember = z.output<typeof staffList>[number];

export const adminReviews = z.array(z.object({ id: z.string(), authorName: z.string(), rating: z.number().nullable(), body: z.string(), isShown: z.boolean(), orderNumber: z.string().nullable().default(null) }));
export type AdminReview = z.output<typeof adminReviews>[number];

export const attention = z.object({ bookings: z.number(), orders: z.number(), callbacks: z.number(), failedMessages: z.number(), soldOut: z.number() });
export type Attention = z.output<typeof attention>;
export const useAttention = () => useQuery({ queryKey: ["admin", "attention"], queryFn: () => request(attention, "GET", "/admin/attention"), refetchInterval: 60_000 });

export const adminCategories = z.array(z.object({ id: z.string(), name: z.string(), isActive: z.boolean(), sortOrder: z.number(), productCount: z.number(), photo: z.url().nullish() }));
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
  minOrderAmount: z.string().nullable(),
  isActive: z.boolean(),
  isPending: z.boolean(),
});
export type AdminZone = z.output<typeof adminZone>;
const tariff = z.object({ minCharge: z.string(), maxCharge: z.string(), perKmCharge: z.string() });
const categoryDelivery = z.object({ tariff: tariff.nullable(), earlier: z.array(z.object({ minKm: z.number(), maxKm: z.number().nullable(), baseCharge: z.string().nullable(), perKmCharge: z.string() })) });
export type CategoryDelivery = z.output<typeof categoryDelivery>;
export const adminDelivery = z.object({
  /** Both are missing in older answers of the API. */
  catering: categoryDelivery.extend({ maxDistanceKm: z.number().nullable() }).optional(),
  snacks: categoryDelivery.optional(),
  /** Missing in older answers of the API. */
  maps: z.object({ isConnected: z.boolean(), hasKitchen: z.boolean(), dailyLimit: z.number(), usage: z.object({ suggestions: z.number(), placeDetails: z.number(), geocoding: z.number(), routes: z.number() }) }).optional(),
  zones: z.array(adminZone), pincodes: z.array(z.object({ pincode: z.string(), distanceKm: z.number(), note: z.string().optional() })),
});

type Method = "POST" | "PUT" | "PATCH" | "DELETE";
/** What visitors see is kept ready by the web server for a while. After these changes it must be made anew. */
const CONTENT = /^\/admin\/(menus|dishes|courses|menu-categories|daily-menus|products|product-categories|delivery|settings|reviews)/;

/** If this fails the change is still saved, and visitors see it within a minute or so. */
const refreshContent = () => fetch("/refresh-content", { method: "POST", keepalive: true, signal: AbortSignal.timeout(5000) }).catch(() => null);

export async function requestChange<T extends z.ZodType>(schema: T, method: Method, path: `/${string}`, body?: unknown): Promise<z.output<T>> {
  const answer = await request(schema, method, path, body);
  if (CONTENT.test(path)) {
    await refreshContent();
    // A page that was being made while the change was saved may have kept the old state after the first clearing.
    setTimeout(() => void refreshContent(), 2000);
  }
  return answer;
}

/** A change whose answer is the new state of the thing on screen under `queryKey`. */
export function useChange<T extends z.ZodType>(schema: T, queryKey: unknown[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { method: Method; path: `/${string}`; body?: unknown }) => requestChange(schema, change.method, change.path, change.body),
    onSuccess: (updated) => {
      queryClient.setQueryData<unknown>(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "attention"] });
    },
    // Someone else may have changed it first, so show what is true now.
    onError: () => void queryClient.invalidateQueries({ queryKey }),
  });
}
