import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { booking, bookingSummary, SLOTS, STATUSES } from "@/features/booking/api";
import { request } from "@/lib/browser-api";

export const settings = z.object({ values: z.record(z.string(), z.unknown()), isBookingOpen: z.boolean(), missingForBooking: z.array(z.string()) });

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
