import { addDays, businessDay, businessInstant } from '../common/business-time.js';
import type { BookingStatus, MealSlot } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';

/** Settings without which online booking must stay closed. Never replace one with a guess. */
const REQUIRED = [
  'catering.maxBookingsPerSlot',
  'catering.maxGuestsPerSlot',
  'payments.cancellationPolicy',
] as const satisfies (keyof AllSettings)[];

type RequiredKey = (typeof REQUIRED)[number];
export type BookingSettings = AllSettings & { [K in RequiredKey]: NonNullable<AllSettings[K]> };

/** Named in the missing list when neither Google nor an SMS provider works: customers could not sign in to finish a booking. */
export const CUSTOMER_SIGN_IN = 'customerSignIn';

export function missingForBooking(settings: AllSettings, canSignIn: boolean): string[] {
  const missing: string[] = REQUIRED.filter((key) => settings[key] === null);
  if (!settings['catering.lunchWindow'] && !settings['catering.dinnerWindow']) missing.push('catering.lunchWindow');
  if (!canSignIn) missing.push(CUSTOMER_SIGN_IN);
  return missing;
}

export function isBookingOpen(settings: AllSettings, canSignIn: boolean): settings is BookingSettings {
  return settings['catering.onlineBookingEnabled'] && missingForBooking(settings, canSignIn).length === 0;
}

export type SlotStatus = 'AVAILABLE' | 'FULL' | 'CLOSED' | 'TOO_SOON' | 'TOO_FAR' | 'NOT_OFFERED';

export interface Ledger {
  isBlocked: boolean;
  isHoliday: boolean;
  maxBookings: number | null;
  maxGuests: number | null;
  bookedCount: number;
  bookedGuests: number;
}

/** When catering is delivered, on the kitchen's clock. Customers choose one of these; no other time is accepted. */
export const DELIVERY_SLOTS = {
  BREAKFAST: ['07:00-08:00', '08:00-09:00'],
  LUNCH: ['11:30-12:00', '12:00-12:30', '12:30-13:00'],
  DINNER: ['18:00-19:00', '19:00-20:00'],
} as const satisfies Record<MealSlot, readonly string[]>;
export type DeliverySlot = (typeof DELIVERY_SLOTS)[MealSlot][number];
export const ALL_DELIVERY_SLOTS: readonly DeliverySlot[] = Object.values(DELIVERY_SLOTS).flat();

const ends = (slot: DeliverySlot) => slot.split('-') as [start: string, end: string];
export const MEAL_NAMES: Record<MealSlot, string> = { BREAKFAST: 'breakfast', LUNCH: 'lunch', DINNER: 'dinner' };
const WINDOWS = { BREAKFAST: 'catering.breakfastWindow', LUNCH: 'catering.lunchWindow', DINNER: 'catering.dinnerWindow' } as const satisfies Record<MealSlot, keyof AllSettings>;
const mealWindow = (settings: AllSettings, meal: MealSlot) => settings[WINDOWS[meal]];
const noticeHours = (settings: AllSettings, meal: MealSlot) => settings[meal === 'BREAKFAST' ? 'catering.breakfastNoticeHours' : 'catering.advanceNoticeHours'];

/** For more guests than this, the food comes packed in boxes. */
export const BOXED_ABOVE_GUESTS = 10;
export const isBoxed = (guests: number) => guests > BOXED_ABOVE_GUESTS;

/** The slots of a meal that lie inside the delivery times the owner has set. None: the meal is not offered. */
export function deliverySlots(settings: AllSettings, meal: MealSlot): DeliverySlot[] {
  const window = mealWindow(settings, meal);
  if (!window) return [];
  return DELIVERY_SLOTS[meal].filter((slot) => ends(slot)[0] >= window.start && ends(slot)[1] <= window.end);
}

/** The instants a delivery slot begins and ends on a day, or null if it does not belong to the meal. */
export function deliveryTimes(settings: AllSettings, day: string, meal: MealSlot, slot: DeliverySlot): { startsAt: Date; endsAt: Date } | null {
  if (!deliverySlots(settings, meal).includes(slot)) return null;
  const [startsAt, endsAt] = ends(slot).map((time) => businessInstant(settings['business.timezone'], day, time)) as [Date, Date];
  return { startsAt, endsAt };
}

/** Time rules only: these cannot change between two requests in the way that capacity can. */
export function timeStatus(settings: AllSettings, day: string, slot: MealSlot, now: Date): SlotStatus {
  const window = mealWindow(settings, slot);
  if (!window || deliverySlots(settings, slot).length === 0) return 'NOT_OFFERED';
  if (businessInstant(settings['business.timezone'], day, window.start).getTime() - now.getTime() < noticeHours(settings, slot) * 3_600_000) return 'TOO_SOON';
  if (day > addDays(businessDay(settings['business.timezone'], now), settings['catering.bookingHorizonDays'])) return 'TOO_FAR';
  return 'AVAILABLE';
}

export function slotStatus(settings: BookingSettings, day: string, slot: MealSlot, guests: number, ledger: Ledger | undefined, now: Date): SlotStatus {
  const byTime = timeStatus(settings, day, slot, now);
  if (byTime !== 'AVAILABLE') return byTime;
  if (ledger?.isBlocked || ledger?.isHoliday) return 'CLOSED';
  const maxBookings = ledger?.maxBookings ?? settings['catering.maxBookingsPerSlot'];
  const maxGuests = ledger?.maxGuests ?? settings['catering.maxGuestsPerSlot'];
  const isFull = (ledger?.bookedCount ?? 0) >= maxBookings || (ledger?.bookedGuests ?? 0) + guests > maxGuests;
  return isFull ? 'FULL' : 'AVAILABLE';
}

/** Where staff may move a booking next. */
export const NEXT_STATUSES: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ['AWAITING_PAYMENT', 'CONFIRMED', 'CANCELLED'],
  AWAITING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};
