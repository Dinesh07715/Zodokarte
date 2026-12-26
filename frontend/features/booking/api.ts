import { z } from "zod";

export const SLOTS = ["LUNCH", "DINNER"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAMES: Record<Slot, string> = { LUNCH: "Lunch", DINNER: "Dinner" };

/** Times on the day of the event, as HH:MM on the kitchen's clock. */
export interface ScheduleInput {
  eventStart: string;
  delivery: string;
  serving: string;
  setup?: string;
}

export const STATUSES = ["PENDING", "AWAITING_PAYMENT", "CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;
const status = z.enum(STATUSES);
export type BookingStatus = z.output<typeof status>;
export const STATUS_NAMES: Record<BookingStatus, string> = {
  PENDING: "Waiting for confirmation",
  AWAITING_PAYMENT: "Waiting for payment",
  CONFIRMED: "Confirmed",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const bookingWindow = z.object({ isOpen: z.boolean(), today: z.iso.date() });

/** `isDeliveryChecked: false`: the owner set no distance limit, so staff look at the address. */
export const eventCheck = z.object({ isDeliveryChecked: z.boolean() });

/** Whether we cater at an address, said for the customer. */
export const reach = z.object({ status: z.enum(["REACHABLE", "CHECKED_BY_HAND", "OUTSIDE", "UNKNOWN"]), message: z.string() });

const slotStatus = z.enum(["AVAILABLE", "FULL", "CLOSED", "TOO_SOON", "TOO_FAR", "NOT_OFFERED"]);
export type SlotStatus = z.output<typeof slotStatus>;
export const availability = z.array(z.object({ date: z.iso.date(), slots: z.array(z.object({ slot: z.enum(SLOTS), status: slotStatus })) }));

const chargeType = z.enum(["PER_PERSON", "FLAT"]);
export const customization = z.object({
  swaps: z.array(
    z.object({
      name: z.string(),
      course: z.string(),
      options: z.array(z.object({ id: z.string(), name: z.string(), extraPerPerson: z.string(), minGuests: z.number() })),
    }),
  ),
  addons: z.array(
    z.object({ id: z.string(), name: z.string(), description: z.string().nullable(), chargeType, price: z.string(), minGuests: z.number() }),
  ),
});

const price = z.object({
  basePricePerPerson: z.string(),
  pricePerPerson: z.string(),
  additionalCharges: z.string(),
  totalAmount: z.string(),
  advanceAmount: z.string(),
  lines: z.array(
    z.object({ type: z.enum(["SWAP", "ADDON"]), replacedName: z.string().nullable(), name: z.string(), chargeType, unitPrice: z.string(), totalPrice: z.string() }),
  ),
});
export type Price = z.output<typeof price>;
export const quote = price.extend({ balanceAmount: z.string(), dishes: z.array(z.string()).default([]) });
export type Quote = z.output<typeof quote>;

export const bookingSummary = z.object({
  bookingNumber: z.string(),
  status,
  eventDate: z.iso.date(),
  slot: z.enum(SLOTS),
  guestCount: z.number(),
  menuName: z.string(),
  totalAmount: z.string(),
  advanceAmount: z.string().optional(),
  amountPaid: z.string().optional(),
});
export type BookingSummary = z.output<typeof bookingSummary>;

export const booking = bookingSummary.extend({
  startsAt: z.string(),
  endsAt: z.string(),
  /** Instants. null: booked before these were asked. */
  schedule: z.object({ eventStart: z.string(), delivery: z.string(), serving: z.string(), setup: z.string().nullable() }).nullable().default(null),
  contact: z.object({ name: z.string(), phone: z.string(), email: z.string().optional() }),
  venue: z.object({ addressLine: z.string(), landmark: z.string().optional(), city: z.string(), state: z.string().optional(), pincode: z.string(), placeId: z.string().optional(), latitude: z.number().optional(), longitude: z.number().optional() }),
  needs: z.object({
    lessSpice: z.boolean(),
    jainFood: z.boolean(),
    hasLiftAccess: z.boolean().optional(),
    floorNumber: z.string().optional(),
    parkingInfo: z.string().optional(),
    instructions: z.string().optional(),
  }),
  courses: z.array(z.object({ name: z.string(), dishes: z.array(z.string()) })),
  price,
  amountPaid: z.string(),
  balanceAmount: z.string(),
  cancellationPolicy: z.string(),
  cancellationReason: z.string().nullable(),
  timeline: z.array(z.object({ status, note: z.string().nullable(), at: z.string() })),
  canCancel: z.boolean(),
});
export type Booking = z.output<typeof booking>;
