import { z } from "zod";
import { plainTime } from "@/features/contact/hours";
import { clockTime, rupees } from "@/lib/format";

export const SLOTS = ["BREAKFAST", "LUNCH", "DINNER"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAMES: Record<Slot, string> = { BREAKFAST: "Breakfast", LUNCH: "Lunch", DINNER: "Dinner" };

/** A delivery slot as the API names it: "12:00-12:30", on the kitchen's clock. */
export const slotText = (deliverySlot: string) => deliverySlot.split("-").map(plainTime).join(" to ");
/** The slot of a booking that has been made. */
export const deliveredText = ({ start, end }: { start: string; end: string }) => `${clockTime(start)} to ${clockTime(end)}`;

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

export const ONION_PREFERENCES = ["WITH_ONIONS", "WITHOUT_ONIONS"] as const;
export const ONION_NAMES: Record<(typeof ONION_PREFERENCES)[number], string> = { WITH_ONIONS: "With onions", WITHOUT_ONIONS: "Without onions" };

const slotNames = z.array(z.string());
/** `deliverySlots`: what each meal offers. Without any, the meal cannot be booked. */
export const bookingWindow = z.object({
  isOpen: z.boolean(),
  today: z.iso.date(),
  deliverySlots: z.object({ BREAKFAST: slotNames.default([]), LUNCH: slotNames, DINNER: slotNames }).default({ BREAKFAST: [], LUNCH: [], DINNER: [] }),
  /** An API that charges delivery by itself, and so takes the address with the menu. */
  chargesDelivery: z.boolean().default(false),
  /** An older API refuses a booking that names an onion preference. */
  takesOnionPreference: z.boolean().default(false),
  /** An older API refuses a booking that asks for menu changes. */
  takesMenuRequests: z.boolean().default(false),
  /** An older API books menus only. */
  takesOwnMenus: z.boolean().default(false),
});
export type DeliverySlots = z.output<typeof bookingWindow>["deliverySlots"];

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

/** Bookings are paid in full. Only older ones were made with an advance, which they keep. */
export const hasAdvance = ({ totalAmount, advanceAmount }: { totalAmount: string; advanceAmount: string }) => Number(advanceAmount) < Number(totalAmount);

const price = z.object({
  basePricePerPerson: z.string(),
  pricePerPerson: z.string(),
  additionalCharges: z.string(),
  totalAmount: z.string(),
  advanceAmount: z.string(),
  /** Part of the total, unless the charge is not known. null: booked while delivery was part of the menu price. */
  delivery: z.object({ charge: z.string().nullable(), distanceKm: z.number().nullable() }).nullable().default(null),
  lines: z.array(
    z.object({ type: z.enum(["SWAP", "ADDON"]), replacedName: z.string().nullable(), name: z.string(), chargeType, unitPrice: z.string(), totalPrice: z.string() }),
  ),
});
export type Price = z.output<typeof price>;
export const quote = price.extend({ balanceAmount: z.string(), dishes: z.array(z.string()).default([]), isBoxed: z.boolean().default(false) });
export type Quote = z.output<typeof quote>;

export const bookingSummary = z.object({
  bookingNumber: z.string(),
  status,
  eventDate: z.iso.date(),
  slot: z.enum(SLOTS),
  /** Instants. null: booked before customers chose a slot. */
  deliverySlot: z.object({ start: z.string(), end: z.string() }).nullable().default(null),
  guestCount: z.number(),
  menuName: z.string(),
  totalAmount: z.string(),
  advanceAmount: z.string().optional(),
  amountPaid: z.string().optional(),
  /** Menu changes were asked for, and nobody has decided yet. */
  isMenuWaiting: z.boolean().default(false),
  /** The customer chose the dishes, and their price is not set yet. The total is without them. */
  isPriceOpen: z.boolean().default(false),
});
export type BookingSummary = z.output<typeof bookingSummary>;

/** Never ₹0 for food that has no price yet. */
export const totalText = ({ isPriceOpen, totalAmount }: Pick<BookingSummary, "isPriceOpen" | "totalAmount">) => (isPriceOpen ? "price not set yet" : rupees(totalAmount));

const courses = z.array(z.object({ name: z.string(), dishes: z.array(z.string()) }));
/** `replacement: null`: the dish is left out. */
const wishes = z.object({ changes: z.array(z.object({ dish: z.string(), replacement: z.string().nullable() })), requirements: z.string().nullable() });
const menuRequest = z.object({
  state: z.enum(["PENDING", "APPROVED", "REJECTED"]),
  /** `package` is what the customer chose. There is no menu behind it. */
  isOwn: z.boolean().default(false),
  /** The original package. The booking's own `courses` are what is served. */
  package: courses,
  asked: wishes,
  agreed: wishes.nullable(),
  charges: z.array(z.object({ name: z.string(), chargeType, price: z.string() })),
  note: z.string().nullable(),
  decidedAt: z.string().nullable(),
});

export const booking = bookingSummary.extend({
  startsAt: z.string(),
  endsAt: z.string(),
  /** Instants, of older bookings only. */
  schedule: z.object({ eventStart: z.string(), delivery: z.string(), serving: z.string(), setup: z.string().nullable() }).nullable().default(null),
  contact: z.object({ name: z.string(), phone: z.string(), email: z.string().optional() }),
  venue: z.object({ addressLine: z.string(), landmark: z.string().optional(), city: z.string(), state: z.string().optional(), pincode: z.string(), placeId: z.string().optional(), latitude: z.number().optional(), longitude: z.number().optional() }),
  needs: z.object({
    lessSpice: z.boolean(),
    jainFood: z.boolean(),
    onionPreference: z.enum(ONION_PREFERENCES).optional(),
    hasLiftAccess: z.boolean().optional(),
    floorNumber: z.string().optional(),
    parkingInfo: z.string().optional(),
    instructions: z.string().optional(),
  }),
  isBoxed: z.boolean().default(false),
  courses,
  menuRequest: menuRequest.nullable().default(null),
  price,
  amountPaid: z.string(),
  balanceAmount: z.string(),
  cancellationPolicy: z.string(),
  cancellationReason: z.string().nullable(),
  timeline: z.array(z.object({ status, note: z.string().nullable(), at: z.string() })),
  canCancel: z.boolean(),
});
export type Booking = z.output<typeof booking>;
