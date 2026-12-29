import { ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PhoneAccountsService } from '../auth/phone-accounts.service.js';
import { SignInMethods } from '../auth/sign-in-methods.service.js';
import { addDays, businessDay } from '../common/business-time.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { HALF_OF, MEAL_WORDS, MEALS, mealsOf } from '../common/meals.js';
import { geoOf } from '../common/point.js';
import { newNumber } from '../common/reference.js';
import { money } from '../common/response.js';
import { DeliveryService, type EventDelivery } from '../delivery/delivery.service.js';
import { RoadDistanceService } from '../delivery/road-distance.service.js';
import { Prisma, type BookingStatus } from '../generated/prisma/client.js';
import type { NotificationEvent } from '../notifications/events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { canPayOnline, minutesFromNow } from '../payments/payment-rules.js';
import { PlacesService } from '../places/places.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { bookingInclude, canWithdraw, deliveryLine, toBooking, toDelivery, toPrice, toSummary, type BookingRow, type PolicySnapshot } from './booking.mapper.js';
import { deliverySlots, deliveryTimes, isBookingOpen, NEXT_STATUSES, slotStatus, timeStatus, type BookingSettings, type SlotStatus } from './booking-rules.js';
import type { BookingResponse, BookingSummaryResponse, CheckEventDto, CheckEventResponse, CreateBookingDto, DayResponse, MenuWishesDto, PriceDto, QuoteDto, QuoteResponse, ReachDto, ReachResponse } from './bookings.dto.js';
import { changedDishes, isWaiting, strayChange, type MenuRequest } from './menu-request.js';
import { addDelivery, pricedMenuInclude, OWN_MENU_NAME, quoteBooking, quoteOwnMenu, type Quote } from './pricing.js';

type Tx = Prisma.TransactionClient;
interface StatusChange {
  /** null: the system itself, such as a verified payment or a passed deadline. */
  changedById: string | null;
  note?: string;
  reason?: string;
}
/** What the customer hears about. */
const MESSAGES: Partial<Record<BookingStatus, NotificationEvent>> = {
  AWAITING_PAYMENT: 'booking.payment_due',
  CONFIRMED: 'booking.confirmed',
  OUT_FOR_DELIVERY: 'booking.dispatched',
  DELIVERED: 'booking.delivered',
  CANCELLED: 'booking.cancelled',
};
const OWN_MENU_SLUG = '_own';
/** Unconfirmed requests hold real capacity, so one customer may not pile them up. */
const MAX_PENDING_PER_CUSTOMER = 3;

const REFUSALS: Record<Exclude<SlotStatus, 'AVAILABLE'>, string> = {
  FULL: 'This date and meal is fully booked for your number of guests. Please choose another.',
  CLOSED: 'The kitchen is closed for this date and meal. Please choose another.',
  TOO_SOON: 'This date is too soon for us to prepare. Please choose a later one.',
  TOO_FAR: 'We are not taking bookings that far ahead yet.',
  NOT_OFFERED: 'We do not offer this meal at the moment.',
};
const unavailable = (status: Exclude<SlotStatus, 'AVAILABLE'>) => new ConflictException({ code: `SLOT_${status}`, message: REFUSALS[status] });

function timesOf(settings: BookingSettings, { eventDate, slot, deliverySlot }: Pick<CreateBookingDto, 'eventDate' | 'slot' | 'deliverySlot'>) {
  const times = deliveryTimes(settings, eventDate, slot, deliverySlot);
  if (!times) throw new UnprocessableEntityException({ code: 'DELIVERY_SLOT_INVALID', message: `Please choose one of the delivery slots offered for ${MEAL_WORDS[slot]}.` });
  return times;
}
/** What the customer would like changed, checked against the dishes they get. null: nothing. */
function menuRequestFor(wishes: MenuWishesDto | undefined, dishes: Quote['dishes'], isOwn: boolean): MenuRequest | null {
  const changes = (wishes?.changes ?? []).map(({ dish, replacement }) => ({ dish, replacement: replacement ?? null }));
  const requirements = wishes?.requirements ?? null;
  if (isOwn) {
    // They choose the dishes themselves, so there is nothing to change.
    if (changes.length > 0) throw new UnprocessableEntityException({ code: 'MENU_REQUEST_INVALID', message: 'Please change the dishes of your own menu itself.' });
    return { state: 'PENDING', isOwn, package: dishes, asked: { changes, requirements }, agreed: null, chargeIds: [], note: null, decidedAt: null };
  }
  if (changes.length === 0 && !requirements) return null;
  const stray = strayChange(dishes, changes);
  if (stray) throw new UnprocessableEntityException({ code: 'MENU_REQUEST_OUTDATED', message: `${stray.dish} is not part of this menu any more, or was already changed. Please look at your menu changes again.` });
  if (changedDishes(dishes, changes).length === 0) throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: 'Please keep at least one dish of the menu.' });
  return { state: 'PENDING', package: dishes, asked: { changes, requirements }, agreed: null, chargeIds: [], note: null, decidedAt: null };
}
type Reach = 'REACHABLE' | 'CHECKED_BY_HAND' | 'OUTSIDE' | 'UNKNOWN';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly signIn: SignInMethods,
    private readonly phones: PhoneAccountsService,
    private readonly notifications: NotificationsService,
    private readonly distances: RoadDistanceService,
    private readonly delivery: DeliveryService,
    private readonly places: PlacesService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async getWindow() {
    const settings = await this.settings.getAll();
    return {
      isOpen: isBookingOpen(settings, await this.signIn.isPossible()),
      today: businessDay(settings['business.timezone']),
      deliverySlots: { BREAKFAST: deliverySlots(settings, 'BREAKFAST'), LUNCH: deliverySlots(settings, 'LUNCH'), EVENING: deliverySlots(settings, 'EVENING'), DINNER: deliverySlots(settings, 'DINNER') },
      chargesDelivery: true,
      takesOnionPreference: true,
      takesMenuRequests: true,
      takesOwnMenus: true,
    };
  }

  /** For display. `create` checks again, inside its transaction. */
  async getAvailability(from: string, days: number, guests: number): Promise<DayResponse[]> {
    const settings = await this.openSettings();
    const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
    const rows = await this.prisma.bookingAvailability.findMany({ where: { date: { gte: new Date(from), lt: new Date(addDays(from, days)) } } });
    const ledgers = new Map(rows.map((row) => [`${row.date.toISOString().slice(0, 10)} ${row.slot}`, row]));
    const now = new Date();
    return dates.map((date) => ({
      date,
      slots: MEALS.map((slot) => ({ slot, status: slotStatus(settings, date, slot, guests, ledgers.get(`${date} ${HALF_OF[slot]}`), now) })),
    }));
  }

  /** Everything about an event that does not depend on the menu. `create` checks it all again. */
  async check({ eventDate, slot, guestCount, deliverySlot, ...address }: CheckEventDto): Promise<CheckEventResponse> {
    const settings = await this.openSettings();
    const { 'catering.minGuests': min, 'catering.maxGuests': max } = settings;
    if (guestCount < min) throw new UnprocessableEntityException({ code: 'TOO_FEW_GUESTS', message: `We cater for at least ${min} guests.` });
    if (guestCount > max) throw new UnprocessableEntityException({ code: 'TOO_MANY_GUESTS', message: `We cater for up to ${max} guests.` });
    const ledger = await this.prisma.bookingAvailability.findUnique({ where: { date_slot: { date: new Date(eventDate), slot: HALF_OF[slot] } } });
    const status = slotStatus(settings, eventDate, slot, guestCount, ledger ?? undefined, new Date());
    if (status !== 'AVAILABLE') throw unavailable(status);
    timesOf(settings, { eventDate, slot, deliverySlot });
    return { isDeliveryChecked: await this.assertInReach(settings, address) };
  }

  /** Whether we cater at an address, as soon as the customer has chosen it. `check` and `create` decide by the same rule. */
  async getReach(address: ReachDto): Promise<ReachResponse> {
    return this.reach(await this.openSettings(), address);
  }

  /** For staff: how far an event is by road, whether or not a limit is set. null when nobody knows. */
  async distanceTo({ pincode, latitude, longitude }: Pick<BookingRow, 'pincode' | 'latitude' | 'longitude'>): Promise<number | null> {
    const { km } = await this.distances.find(pincode, geoOf({ latitude: latitude?.toNumber(), longitude: longitude?.toNumber() }));
    return km?.toDecimalPlaces(2).toNumber() ?? null;
  }

  /** The point or the place, if the PIN code can be trusted to hold it. */
  private async placeOf({ pincode, placeId, ...at }: ReachDto): Promise<string | null> {
    return geoOf(at) ?? (placeId && (await this.places.isIn(placeId, pincode)) ? placeId : null);
  }

  private async locate(address: ReachDto): Promise<EventDelivery> {
    return this.delivery.locateEvent(address.pincode, await this.placeOf(address));
  }

  private async reach(settings: BookingSettings, address: ReachDto): Promise<ReachResponse & { status: Reach }> {
    const limit = settings['catering.maxDistanceKm'];
    if (limit === null) return { status: 'CHECKED_BY_HAND', message: 'We check that we can deliver to this address before we confirm.' };
    const { pincode } = address;
    const destination = await this.distances.find(pincode, await this.placeOf(address));
    if (!destination.km) {
      const message = destination.isTemporary ? 'We cannot work out the distance right now. Please try again in a few minutes, or contact us to book.' : `We could not work out the distance to ${pincode}. Please check the PIN code, or contact us to book.`;
      return { status: 'UNKNOWN', message };
    }
    const distanceKm = destination.km.toDecimalPlaces(2).toNumber();
    const distance = { distanceKm, distanceMeters: destination.km.mul(1000).round().toNumber() };
    if (destination.km.gt(limit)) return { status: 'OUTSIDE', ...distance, message: `We do not cater in ${pincode} yet: it is ${distanceKm} km by road, and we travel up to ${limit} km. Please enter another address, or contact us.` };
    return { status: 'REACHABLE', ...distance, message: `We cater in ${pincode}. It is ${distanceKm} km by road from our kitchen.` };
  }

  /** false: the owner has set no limit, so there is nothing to check against. */
  private async assertInReach(settings: BookingSettings, address: ReachDto): Promise<boolean> {
    const { status, message } = await this.reach(settings, address);
    if (status === 'UNKNOWN') throw new UnprocessableEntityException({ code: 'DISTANCE_UNKNOWN', message });
    if (status === 'OUTSIDE') throw new UnprocessableEntityException({ code: 'OUTSIDE_SERVICE_AREA', message });
    return status === 'REACHABLE';
  }

  async quote({ pincode, placeId, latitude, longitude, ...choice }: PriceDto): Promise<QuoteResponse> {
    const settings = await this.openSettings();
    const destination = pincode === undefined ? null : await this.locate({ pincode, placeId, latitude, longitude });
    const quote = await this.price(this.prisma, choice, settings, destination);
    return { ...toPrice(quote, toDelivery(quote)), balanceAmount: money(quote.totalAmount.sub(quote.advanceAmount)), dishes: quote.dishes.map((dish) => dish.dishName) };
  }

  async create(customerId: string, dto: CreateBookingDto): Promise<BookingResponse> {
    const settings = await this.openSettings();
    const repeatKey = { customerId_idempotencyKey: { customerId, idempotencyKey: dto.idempotencyKey } };

    // Outside the transaction, because it may ask the maps provider. A repeated submission is answered as before.
    const isRepeat = (await this.prisma.booking.count({ where: { customerId, idempotencyKey: dto.idempotencyKey } })) > 0;
    let destination: EventDelivery | null = null;
    if (!isRepeat) {
      await this.phones.assertProven(customerId);
      await this.assertInReach(settings, dto.venue);
      destination = await this.locate(dto.venue);
    }

    const booking = await this.prisma.$transaction(async (tx) => {
      // One booking at a time per customer: makes repeats and the pending limit exact.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`booking:${customerId}`}))`;
      const existing = await tx.booking.findUnique({ where: repeatKey, include: bookingInclude });
      if (existing) return existing;

      const pending = await tx.booking.count({ where: { customerId, status: { in: ['PENDING', 'AWAITING_PAYMENT'] } } });
      if (pending >= MAX_PENDING_PER_CUSTOMER) {
        throw new ConflictException({
          code: 'TOO_MANY_PENDING',
          message: `You already have ${pending} requests waiting for confirmation. Please wait for our reply, or cancel one.`,
        });
      }

      const quote = await this.price(tx, dto, settings, destination);
      if (money(quote.totalAmount) !== dto.expectedTotal) {
        throw new ConflictException({ code: 'PRICE_CHANGED', message: 'The price has changed since you saw it. Please review the new total.' });
      }
      if (quote.menu.id && !mealsOf(settings['catering.menuMeals'], quote.menu.id).includes(dto.slot)) {
        throw new UnprocessableEntityException({ code: 'MENU_NOT_FOR_MEAL', message: `${quote.menu.name} is not offered for ${MEAL_WORDS[dto.slot]}. Please choose another menu or meal.` });
      }
      const byTime = timeStatus(settings, dto.eventDate, dto.slot, new Date());
      if (byTime !== 'AVAILABLE') throw unavailable(byTime);
      const delivery = timesOf(settings, dto);
      const availabilityId = await this.reserve(tx, dto, settings);

      // Extras chosen at a set price come after the dishes of the package.
      const menuRequest = menuRequestFor(dto.menuRequest, quote.dishes.slice(0, quote.dishes.length - dto.addonIds.length), !!dto.ownMenu);
      // Whoever asks for changes, or whose delivery has no price yet, sees the final price before paying.
      const paysNow = canPayOnline(settings, this.env) && !settings['payments.reviewBookingsFirst'] && !menuRequest && quote.delivery?.charge !== null;
      const status = paysNow ? 'AWAITING_PAYMENT' : 'PENDING';
      const { contact, venue, needs } = dto;
      const agreed = toDelivery(quote);
      const created = await tx.booking.create({
        data: {
          bookingNumber: newNumber('booking'),
          customerId,
          status,
          holdExpiresAt: paysNow ? minutesFromNow(settings['payments.holdMinutes']) : null,
          idempotencyKey: dto.idempotencyKey,
          availabilityId,
          eventDate: new Date(dto.eventDate),
          slot: HALF_OF[dto.slot],
          eventStartsAt: delivery.startsAt,
          eventEndsAt: delivery.endsAt,
          guestCount: dto.guestCount,
          deliveryAt: delivery.startsAt,
          contactName: contact.name,
          contactPhone: contact.phone,
          contactEmail: contact.email,
          addressLine: venue.addressLine,
          landmark: venue.landmark,
          city: venue.city,
          state: venue.state,
          pincode: venue.pincode,
          placeId: venue.placeId,
          latitude: venue.latitude,
          longitude: venue.longitude,
          lessSpice: needs.lessSpice,
          jainFood: needs.jainFood,
          specialInstructions: needs.instructions,
          menuId: quote.menu.id ?? (await this.ownMenuRow(tx)),
          menuName: quote.menu.name,
          basePricePerPerson: quote.basePricePerPerson,
          pricePerPerson: quote.pricePerPerson,
          additionalCharges: quote.additionalCharges,
          totalAmount: quote.totalAmount,
          // Bookings are paid in full: what confirms this one is all of it.
          advanceAmount: quote.advanceAmount,
          policySnapshot: { cancellationPolicy: settings['payments.cancellationPolicy'], meal: dto.slot, ...(agreed && { delivery: { ...agreed } }), ...(needs.onionPreference && { onionPreference: needs.onionPreference }), ...(menuRequest && { menuRequest }) } satisfies PolicySnapshot,
          items: { create: quote.dishes.map((dish, sortOrder) => ({ ...dish, sortOrder })) },
          customizations: { create: quote.delivery?.charge ? [...quote.lines, deliveryLine(quote.delivery.charge)] : quote.lines },
          statusUpdates: { create: { status } },
        },
        include: bookingInclude,
      });
      await tx.customerProfile.updateMany({ where: { userId: customerId, fullName: null }, data: { fullName: contact.name } });
      await this.notifications.queue(tx, paysNow ? 'booking.payment_due' : 'booking.received', { bookingId: created.id });
      // Someone who still has to pay may never do so: staff hear of it with the payment.
      if (!paysNow) await this.notifications.queue(tx, 'staff.booking', { bookingId: created.id });
      return created;
    });
    return toBooking(booking);
  }

  async listMine(customerId: string): Promise<BookingSummaryResponse[]> {
    const bookings = await this.prisma.booking.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 100 });
    return bookings.map(toSummary);
  }

  async getMine(customerId: string, bookingNumber: string): Promise<BookingResponse> {
    return toBooking(await this.find({ customerId, bookingNumber }));
  }

  /** Customers may withdraw a request until we confirm it. After that the cancellation policy applies. */
  async cancelMine(customerId: string, bookingNumber: string): Promise<BookingResponse> {
    const booking = await this.find({ customerId, bookingNumber });
    if (!canWithdraw(booking)) {
      throw new ConflictException({ code: 'CANNOT_CANCEL', message: 'This booking can no longer be cancelled online. Please contact us.' });
    }
    return this.changeStatus(booking, 'CANCELLED', { changedById: customerId, reason: 'Cancelled by customer' });
  }

  async find(where: { bookingNumber: string; customerId?: string }): Promise<BookingRow> {
    const booking = await this.prisma.booking.findFirst({ where, include: bookingInclude });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'We could not find this booking.' });
    return booking;
  }

  async changeStatus(booking: BookingRow, status: BookingStatus, change: StatusChange): Promise<BookingResponse> {
    await this.prisma.$transaction((tx) => this.applyStatus(tx, booking, status, change));
    return toBooking(await this.find({ bookingNumber: booking.bookingNumber }));
  }

  /** The single path for every status change: checks it, keeps capacity right and records the timeline. */
  async applyStatus(tx: Tx, booking: BookingRow, status: BookingStatus, { changedById, note, reason }: StatusChange): Promise<void> {
    if (!NEXT_STATUSES[booking.status].includes(status)) {
      throw new ConflictException({ code: 'STATUS_NOT_ALLOWED', message: `A booking that is ${booking.status} cannot become ${status}.` });
    }
    if ((status === 'AWAITING_PAYMENT' || status === 'CONFIRMED') && isWaiting(booking)) {
      throw new ConflictException({ code: 'MENU_REQUEST_OPEN', message: 'The customer asked for menu changes. Approve or reject them first.' });
    }
    if (status === 'CONFIRMED') await this.recheck(tx, booking);
    const now = new Date();
    const { count } = await tx.booking.updateMany({
      where: { id: booking.id, status: booking.status },
      data: {
        status,
        holdExpiresAt: status === 'AWAITING_PAYMENT' ? await this.advanceDeadline(tx, booking) : null,
        ...(status === 'CONFIRMED' && { confirmedAt: now }),
        ...(status === 'CANCELLED' && { cancelledAt: now, cancellationReason: reason, capacityReleasedAt: now }),
      },
    });
    if (count === 0) throw new ConflictException({ code: 'STATUS_CHANGED', message: 'Someone else has just updated this booking. Please reload it.' });
    if (status === 'CANCELLED') {
      // The status check above lets this run once per booking.
      await tx.bookingAvailability.update({
        where: { id: booking.availabilityId },
        data: { bookedCount: { decrement: 1 }, bookedGuests: { decrement: booking.guestCount } },
      });
    }
    await tx.bookingStatusUpdate.create({ data: { bookingId: booking.id, status, note: note ?? reason, changedById } });
    const event = MESSAGES[status];
    if (event) await this.notifications.queue(tx, event, { bookingId: booking.id }, { note: note ?? reason });
    const isNews = status === 'CONFIRMED' && changedById === null;
    if (isNews) await this.notifications.queue(tx, 'staff.booking', { bookingId: booking.id });
  }

  private async advanceDeadline(tx: Tx, booking: BookingRow): Promise<Date | null> {
    const { 'payments.advanceDeadlineHours': hours } = await this.settings.getAll(tx);
    return hours === null ? null : new Date(Math.min(minutesFromNow(hours * 60).getTime(), booking.eventStartsAt.getTime()));
  }

  /** A confirmation is a promise, so everything that could have changed since the request is checked again. */
  private async recheck(tx: Tx, booking: BookingRow): Promise<void> {
    if (booking.eventStartsAt <= new Date()) {
      throw new ConflictException({ code: 'EVENT_PASSED', message: 'This event date has passed.' });
    }
    const [ledger] = await tx.$queryRaw<{ closed: boolean }[]>`
      SELECT is_blocked OR is_holiday AS closed FROM booking_availability WHERE id = ${booking.availabilityId}::uuid FOR UPDATE`;
    if (!ledger || ledger.closed || booking.capacityReleasedAt) {
      throw new ConflictException({ code: 'SLOT_CLOSED', message: 'This date and meal has been closed since the request. Reopen it before confirming.' });
    }
    const perPerson = booking.customizations.filter((c) => c.chargeType === 'PER_PERSON').reduce((sum, c) => sum.add(c.unitPrice), booking.basePricePerPerson);
    const flat = booking.customizations.filter((c) => c.chargeType === 'FLAT').reduce((sum, c) => sum.add(c.unitPrice), new Prisma.Decimal(0));
    if (!perPerson.mul(booking.guestCount).add(flat).equals(booking.totalAmount)) {
      throw new ConflictException({ code: 'PRICE_MISMATCH', message: 'The total does not match the menu and extras. Do not confirm; please report this.' });
    }
  }

  /**
   * Takes capacity or fails. The conditions sit in the UPDATE itself, which locks the row,
   * so two customers can never both get the last place.
   */
  private async reserve(tx: Tx, { eventDate, slot, guestCount }: CreateBookingDto, settings: BookingSettings): Promise<string> {
    await tx.$executeRaw`
      INSERT INTO booking_availability (id, date, slot, updated_at)
      VALUES (gen_random_uuid(), ${eventDate}::date, ${HALF_OF[slot]}::"MealSlot", now())
      ON CONFLICT (date, slot) DO NOTHING`;
    const [reserved] = await tx.$queryRaw<{ id: string }[]>`
      UPDATE booking_availability
      SET booked_count = booked_count + 1, booked_guests = booked_guests + ${guestCount}, updated_at = now()
      WHERE date = ${eventDate}::date AND slot = ${HALF_OF[slot]}::"MealSlot"
        AND NOT is_blocked AND NOT is_holiday
        AND booked_count < COALESCE(max_bookings, ${settings['catering.maxBookingsPerSlot']}::int)
        AND booked_guests + ${guestCount} <= COALESCE(max_guests, ${settings['catering.maxGuestsPerSlot']}::int)
      RETURNING id`;
    if (reserved) return reserved.id;
    const row = await tx.bookingAvailability.findUniqueOrThrow({ where: { date_slot: { date: new Date(eventDate), slot: HALF_OF[slot] } } });
    throw unavailable(row.isBlocked || row.isHoliday ? 'CLOSED' : 'FULL');
  }

  private async price(db: Tx, dto: QuoteDto, settings: BookingSettings, destination: EventDelivery | null): Promise<Quote & { menu: { id: string | null; name: string } }> {
    if (dto.ownMenu) {
      if (dto.menuSlug !== undefined || dto.swapOptionIds.length > 0 || dto.addonIds.length > 0) throw new UnprocessableEntityException({ code: 'MENU_CHOICE_INVALID', message: 'Choose either a menu or your own dishes.' });
      const dishes = await db.dish.findMany({ where: { name: { in: dto.ownMenu.dishes }, isActive: true, deletedAt: null }, include: { category: true } });
      const { _min: smallest } = await db.cateringMenu.aggregate({ where: { isActive: true, deletedAt: null }, _min: { minGuests: true } });
      const own = quoteOwnMenu(dishes, dto.ownMenu, dto.guestCount, smallest.minGuests ?? 0, settings);
      return { ...(destination ? addDelivery(own, destination) : own), menu: { id: null, name: OWN_MENU_NAME } };
    }
    // One after the other: inside a transaction both use the same connection.
    const menu = await db.cateringMenu.findFirst({ where: { slug: dto.menuSlug, isActive: true, deletedAt: null }, include: pricedMenuInclude });
    const addons = await db.menuAddon.findMany({ where: { id: { in: dto.addonIds } }, include: { dish: { include: { category: true } } } });
    if (!menu) throw new UnprocessableEntityException({ code: 'MENU_UNAVAILABLE', message: 'This menu is no longer offered. Please choose another.' });
    const food = quoteBooking(menu, addons, dto, settings);
    return { ...(destination ? addDelivery(food, destination) : food), menu };
  }

  /**
   * Every booking belongs to a menu. This one stands for "none of them": it is never on sale and, as a deleted menu,
   * never listed. No name of a menu can lead to its slug.
   */
  private async ownMenuRow(tx: Tx): Promise<string> {
    await tx.$executeRaw`
      INSERT INTO catering_menus (id, slug, name, price_per_person, min_guests, is_active, deleted_at, updated_at)
      VALUES (gen_random_uuid(), ${OWN_MENU_SLUG}, ${OWN_MENU_NAME}, 1, 1, false, now(), now())
      ON CONFLICT (slug) DO NOTHING`;
    return (await tx.cateringMenu.findUniqueOrThrow({ where: { slug: OWN_MENU_SLUG }, select: { id: true } })).id;
  }

  private async openSettings(): Promise<BookingSettings> {
    const settings = await this.settings.getAll();
    if (!isBookingOpen(settings, await this.signIn.isPossible())) {
      throw new ConflictException({ code: 'BOOKING_CLOSED', message: 'Online booking is not open yet. Please contact us to book.' });
    }
    return settings;
  }
}
