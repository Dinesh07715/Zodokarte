import { money } from '../common/response.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { BookingResponse, BookingSummaryResponse, DeliverySlotResponse, PriceResponse, ScheduleResponse } from './bookings.dto.js';
import type { Quote } from './pricing.js';

export const bookingInclude = {
  items: { orderBy: { sortOrder: 'asc' } },
  customizations: true,
  statusUpdates: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.BookingInclude;
export type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** The terms as they stood when the customer booked. */
export interface PolicySnapshot extends Prisma.JsonObject {
  cancellationPolicy: string;
}

export const toPrice = (quote: Omit<Quote, 'dishes'>): PriceResponse => ({
  basePricePerPerson: money(quote.basePricePerPerson),
  pricePerPerson: money(quote.pricePerPerson),
  additionalCharges: money(quote.additionalCharges),
  totalAmount: money(quote.totalAmount),
  advanceAmount: money(quote.advanceAmount),
  lines: quote.lines.map((line) => ({
    type: line.type,
    replacedName: line.replacedName,
    name: line.name,
    chargeType: line.chargeType,
    unitPrice: money(line.unitPrice),
    totalPrice: money(line.totalPrice),
  })),
});

/** Customers may withdraw until we have confirmed or they have paid. */
export const canWithdraw = (booking: Pick<BookingRow, 'status' | 'amountPaid'>): boolean =>
  booking.status === 'PENDING' || (booking.status === 'AWAITING_PAYMENT' && booking.amountPaid.isZero());

/** Only new bookings have a delivery time without the start of the event: their slot is what `eventStartsAt` and `eventEndsAt` hold. */
const toDeliverySlot = ({ functionStartsAt, deliveryAt, eventStartsAt, eventEndsAt }: Omit<BookingRow, keyof typeof bookingInclude>): DeliverySlotResponse | null =>
  deliveryAt && !functionStartsAt ? { start: eventStartsAt.toISOString(), end: eventEndsAt.toISOString() } : null;

export const toSummary = (booking: Omit<BookingRow, keyof typeof bookingInclude>): BookingSummaryResponse => ({
  bookingNumber: booking.bookingNumber,
  status: booking.status,
  eventDate: booking.eventDate.toISOString().slice(0, 10),
  slot: booking.slot,
  deliverySlot: toDeliverySlot(booking),
  guestCount: booking.guestCount,
  menuName: booking.menuName,
  totalAmount: money(booking.totalAmount),
  advanceAmount: money(booking.advanceAmount),
  amountPaid: money(booking.amountPaid),
});

const toSchedule = ({ functionStartsAt, deliveryAt, servingAt, setupAt }: BookingRow): ScheduleResponse | null =>
  functionStartsAt && deliveryAt && servingAt
    ? { eventStart: functionStartsAt.toISOString(), delivery: deliveryAt.toISOString(), serving: servingAt.toISOString(), setup: setupAt?.toISOString() ?? null }
    : null;

export function toBooking(booking: BookingRow): BookingResponse {
  const courses = Map.groupBy(booking.items, (item) => item.categoryName);
  return {
    ...toSummary(booking),
    startsAt: booking.eventStartsAt.toISOString(),
    endsAt: booking.eventEndsAt.toISOString(),
    schedule: toSchedule(booking),
    contact: { name: booking.contactName, phone: booking.contactPhone, email: booking.contactEmail ?? undefined },
    venue: { addressLine: booking.addressLine, landmark: booking.landmark ?? undefined, city: booking.city, state: booking.state ?? undefined, pincode: booking.pincode, placeId: booking.placeId ?? undefined, latitude: booking.latitude?.toNumber(), longitude: booking.longitude?.toNumber() },
    isBoxed: booking.isBoxed,
    needs: {
      lessSpice: booking.lessSpice,
      jainFood: booking.jainFood,
      hasLiftAccess: booking.hasLiftAccess ?? undefined,
      floorNumber: booking.floorNumber ?? undefined,
      parkingInfo: booking.parkingInfo ?? undefined,
      instructions: booking.specialInstructions ?? undefined,
    },
    courses: [...courses].map(([name, items]) => ({ name, dishes: items.map((item) => item.dishName) })),
    price: toPrice({ ...booking, lines: booking.customizations }),
    balanceAmount: money(booking.totalAmount.sub(booking.amountPaid)),
    cancellationPolicy: (booking.policySnapshot as PolicySnapshot).cancellationPolicy,
    cancellationReason: booking.cancellationReason,
    timeline: booking.statusUpdates.map((update) => ({ status: update.status, note: update.note, at: update.createdAt.toISOString() })),
    canCancel: canWithdraw(booking),
  };
}
