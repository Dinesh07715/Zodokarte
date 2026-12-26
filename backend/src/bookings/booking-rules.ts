import { addDays, businessDay, businessInstant } from '../common/business-time.js';
import type { BookingStatus, MealSlot } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';

/** Settings without which online booking must stay closed. Never replace one with a guess. */
const REQUIRED = [
  'catering.maxBookingsPerSlot',
  'catering.maxGuestsPerSlot',
  'payments.advance',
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

export function slotWindow(settings: AllSettings, day: string, slot: MealSlot): { startsAt: Date; endsAt: Date } | null {
  const window = settings[slot === 'LUNCH' ? 'catering.lunchWindow' : 'catering.dinnerWindow'];
  if (!window) return null;
  const zone = settings['business.timezone'];
  return { startsAt: businessInstant(zone, day, window.start), endsAt: businessInstant(zone, day, window.end) };
}

export interface Schedule {
  eventStart: string;
  delivery: string;
  serving: string;
  setup?: string;
}

/** What is impossible about these times (HH:MM, one day), or null. They say when; `timeStatus` says whether the day can be booked. */
export function scheduleProblem(settings: AllSettings, slot: MealSlot, { eventStart, delivery, serving, setup }: Schedule): string | null {
  const window = settings[slot === 'LUNCH' ? 'catering.lunchWindow' : 'catering.dinnerWindow'];
  if (window && (delivery < window.start || delivery > window.end)) {
    return `We deliver ${slot === 'LUNCH' ? 'lunch' : 'dinner'} between ${window.start} and ${window.end}. Please choose a delivery time in between.`;
  }
  if (serving < delivery) return 'The food cannot be served before it is delivered. Please change one of the times.';
  if (serving < eventStart) return 'The food cannot be served before the event starts. Please change one of the times.';
  if (setup && setup > serving) return 'Setting up has to come before the food is served. Please change one of the times.';
  return null;
}

/** Time rules only: these cannot change between two requests in the way that capacity can. */
export function timeStatus(settings: AllSettings, day: string, slot: MealSlot, now: Date): SlotStatus {
  const window = slotWindow(settings, day, slot);
  if (!window) return 'NOT_OFFERED';
  if (window.startsAt.getTime() - now.getTime() < settings['catering.advanceNoticeHours'] * 3_600_000) return 'TOO_SOON';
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
