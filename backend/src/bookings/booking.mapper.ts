import { mealOf, type Meal } from '../common/meals.js';
import { money } from '../common/response.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { BookedCourseResponse, BookingResponse, BookingSummaryResponse, DeliveryPriceResponse, DeliverySlotResponse, MenuRequestResponse, PriceResponse, ScheduleResponse } from './bookings.dto.js';
import { isPriceOpen, isWaiting, menuRequestOf, type MenuRequest } from './menu-request.js';
import type { Quote } from './pricing.js';

export const bookingInclude = {
  items: { orderBy: { sortOrder: 'asc' } },
  customizations: true,
  statusUpdates: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.BookingInclude;
export type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export const ONION_PREFERENCES = ['WITH_ONIONS', 'WITHOUT_ONIONS'] as const;
export type OnionPreference = (typeof ONION_PREFERENCES)[number];

/** The terms as they stood when the customer booked. */
export interface PolicySnapshot extends Prisma.JsonObject {
  cancellationPolicy: string;
  /** Not on snack orders, nor on bookings made while delivery was part of the menu price. */
  delivery?: { charge: string | null; distanceKm: number | null };
  /** Part of what was agreed. Absent: the customer did not say. */
  onionPreference?: OnionPreference;
  /** Absent on bookings made before tiffin was offered. */
  meal?: Meal;
  /** Absent: the package as it is on the menu. */
  menuRequest?: MenuRequest;
}

/** The booked charge is also one of the booking's lines, so that these always add up to its total. */
export const DELIVERY_LINE = 'Delivery charge';
type Line = Quote['lines'][number];
export const deliveryLine = (charge: Prisma.Decimal): Line => ({ type: 'ADDON', replacedName: null, name: DELIVERY_LINE, chargeType: 'FLAT', unitPrice: charge, totalPrice: charge });
const isDeliveryLine = (line: Line, charge: string) => line.type === 'ADDON' && line.name === DELIVERY_LINE && money(line.totalPrice) === charge;
export const toDelivery = ({ delivery }: Pick<Quote, 'delivery'>): DeliveryPriceResponse | null =>
  delivery && { charge: delivery.charge && money(delivery.charge), distanceKm: delivery.km?.toNumber() ?? null };

export const toPrice = (quote: Omit<Quote, 'dishes' | 'delivery'>, delivery: DeliveryPriceResponse | null): PriceResponse => ({
  basePricePerPerson: money(quote.basePricePerPerson),
  pricePerPerson: money(quote.pricePerPerson),
  additionalCharges: money(quote.additionalCharges),
  totalAmount: money(quote.totalAmount),
  advanceAmount: money(quote.advanceAmount),
  delivery,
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
  slot: mealOf(booking),
  deliverySlot: toDeliverySlot(booking),
  guestCount: booking.guestCount,
  menuName: booking.menuName,
  totalAmount: money(booking.totalAmount),
  advanceAmount: money(booking.advanceAmount),
  amountPaid: money(booking.amountPaid),
  isMenuWaiting: booking.status === 'PENDING' && isWaiting(booking),
  isPriceOpen: isPriceOpen(booking),
});

const toSchedule = ({ functionStartsAt, deliveryAt, servingAt, setupAt }: BookingRow): ScheduleResponse | null =>
  functionStartsAt && deliveryAt && servingAt
    ? { eventStart: functionStartsAt.toISOString(), delivery: deliveryAt.toISOString(), serving: servingAt.toISOString(), setup: setupAt?.toISOString() ?? null }
    : null;

const toCourses = (dishes: { dishName: string; categoryName: string }[]): BookedCourseResponse[] =>
  [...Map.groupBy(dishes, (dish) => dish.categoryName)].map(([name, items]) => ({ name, dishes: items.map((item) => item.dishName) }));

function toMenuRequest(booking: BookingRow): MenuRequestResponse | null {
  const request = menuRequestOf(booking);
  if (!request) return null;
  const { state, asked, agreed, note, decidedAt, chargeIds } = request;
  const charges = chargeIds.flatMap((id) => booking.customizations.filter((line) => line.id === id));
  return { state, isOwn: !!request.isOwn, package: toCourses(request.package), asked, agreed, charges: charges.map(({ name, chargeType, unitPrice }) => ({ name, chargeType, price: money(unitPrice) })), note, decidedAt };
}

export function toBooking(booking: BookingRow): BookingResponse {
  const { cancellationPolicy, delivery = null, onionPreference } = booking.policySnapshot as PolicySnapshot;
  // Shown by itself, and not among the dishes.
  const charged = booking.customizations.find((line) => delivery?.charge && isDeliveryLine(line, delivery.charge));
  return {
    ...toSummary(booking),
    startsAt: booking.eventStartsAt.toISOString(),
    endsAt: booking.eventEndsAt.toISOString(),
    schedule: toSchedule(booking),
    contact: { name: booking.contactName, phone: booking.contactPhone, email: booking.contactEmail ?? undefined },
    venue: { addressLine: booking.addressLine, landmark: booking.landmark ?? undefined, city: booking.city, state: booking.state ?? undefined, pincode: booking.pincode, placeId: booking.placeId ?? undefined, latitude: booking.latitude?.toNumber(), longitude: booking.longitude?.toNumber() },
    needs: {
      lessSpice: booking.lessSpice,
      jainFood: booking.jainFood,
      onionPreference,
      hasLiftAccess: booking.hasLiftAccess ?? undefined,
      floorNumber: booking.floorNumber ?? undefined,
      parkingInfo: booking.parkingInfo ?? undefined,
      instructions: booking.specialInstructions ?? undefined,
    },
    courses: toCourses(booking.items),
    menuRequest: toMenuRequest(booking),
    price: toPrice({ ...booking, lines: booking.customizations.filter((line) => line !== charged) }, delivery),
    balanceAmount: money(booking.totalAmount.sub(booking.amountPaid)),
    cancellationPolicy,
    cancellationReason: booking.cancellationReason,
    timeline: booking.statusUpdates.map((update) => ({ status: update.status, note: update.note, at: update.createdAt.toISOString() })),
    canCancel: canWithdraw(booking),
  };
}
