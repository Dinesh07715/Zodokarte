import { Injectable } from '@nestjs/common';
import { addDays, businessDay, businessInstant } from '../common/business-time.js';
import { money } from '../common/response.js';
import { Prisma, type BookingStatus, type OrderStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { ActivityResponse, AttentionResponse, DashboardResponse, EventResponse, MoneyByPeriodResponse, OutstandingResponse, ReportResponse, SearchHitResponse } from './reports.dto.js';

/** Agreed with the customer and not cancelled. What is unpaid on these is owed. */
const AGREED_BOOKINGS: BookingStatus[] = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const AGREED_ORDERS: OrderStatus[] = ['PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const RECENT = 10;
const MONTHS = 12;
const LONGEST_LIST = 100;

type Sums = { period: string; catering: Prisma.Decimal; snacks: Prisma.Decimal };
const ZERO = new Prisma.Decimal(0);

/** Read-only figures. Revenue is money received less money sent back, on the day it moved. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Work that waits for staff. Asked for often, so it only counts. */
  async attention(): Promise<AttentionResponse> {
    const [bookings, orders, callbacks, failedMessages, [soldOut]] = await Promise.all([
      this.prisma.booking.count({ where: { status: 'PENDING' } }),
      this.prisma.snackOrder.count({ where: { OR: [{ status: 'PAYMENT_CONFIRMED' }, { status: 'PLACED', holdExpiresAt: null }] } }),
      this.prisma.callbackRequest.count({ where: { status: 'NEW' } }),
      this.prisma.notification.count({ where: { status: 'FAILED' } }),
      this.prisma.$queryRaw<[{ count: number }]>`
        SELECT count(*)::int AS count FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN inventory i ON i.variant_id = v.id
        WHERE v.is_active AND v.deleted_at IS NULL AND p.status = 'ACTIVE' AND p.deleted_at IS NULL AND COALESCE(i.quantity - i.reserved, 0) <= 0`,
    ]);
    return { bookings, orders, callbacks, failedMessages, soldOut: soldOut.count };
  }

  async dashboard(withMoney: boolean): Promise<DashboardResponse> {
    const timeZone = await this.settings.get('business.timezone');
    const today = businessDay(timeZone);
    const agreed = { status: { in: AGREED_BOOKINGS } };
    const firstOfMonth = `${today.slice(0, 7)}-01`;
    const [bookings, orders, todaysEvents, upcoming, activity] = await Promise.all([
      this.prisma.booking.groupBy({ by: ['status'], _count: true }),
      this.prisma.snackOrder.groupBy({ by: ['status'], _count: true }),
      this.prisma.booking.findMany({ where: { ...agreed, eventDate: new Date(today) }, orderBy: { eventStartsAt: 'asc' } }),
      this.prisma.booking.findMany({ where: { ...agreed, eventDate: { gt: new Date(today) } }, orderBy: { eventStartsAt: 'asc' }, take: 5 }),
      this.activity(),
    ]);
    const count = (rows: { status: string; _count: number }[], ...statuses: string[]) => rows.reduce((sum, r) => (statuses.length === 0 || statuses.includes(r.status) ? sum + r._count : sum), 0);
    return {
      today,
      bookings: { total: count(bookings), pending: count(bookings, 'PENDING', 'AWAITING_PAYMENT'), confirmed: count(bookings, 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY') },
      orders: { total: count(orders), open: count(orders, 'PLACED', ...AGREED_ORDERS.filter((s) => s !== 'DELIVERED')) },
      money: withMoney ? await this.money(timeZone, firstOfMonth, today) : null,
      todaysEvents: todaysEvents.map(toEvent),
      upcoming: upcoming.map(toEvent),
      activity,
    };
  }

  private async money(timeZone: string, firstOfMonth: string, today: string) {
    const [month, all, [owed]] = await Promise.all([
      this.revenue('month', timeZone, firstOfMonth, today),
      this.revenue('year', timeZone, '2000-01-01', today),
      this.prisma.$queryRaw<[{ total: Prisma.Decimal }]>`SELECT COALESCE(sum(balance), 0) AS total FROM (${owing(timeZone)}) owing`,
    ]);
    const total = (rows: Sums[]) => money(rows.reduce((sum, r) => sum.add(r.catering).add(r.snacks), ZERO));
    return { revenueThisMonth: total(month), revenueTotal: total(all), outstanding: money(new Prisma.Decimal(owed.total)) };
  }

  private async activity(): Promise<ActivityResponse[]> {
    const latest = { orderBy: { createdAt: 'desc' as const }, take: RECENT };
    const by = { changedBy: { select: { email: true } } };
    const [bookings, orders, callbacks] = await Promise.all([
      this.prisma.bookingStatusUpdate.findMany({ ...latest, include: { ...by, booking: { select: { bookingNumber: true, contactName: true } } } }),
      this.prisma.deliveryStatusUpdate.findMany({ ...latest, include: { ...by, order: { select: { orderNumber: true, contactName: true } } } }),
      this.prisma.callbackRequest.findMany(latest),
    ]);
    return [
      ...bookings.map((u) => ({ kind: 'BOOKING' as const, id: u.booking.bookingNumber, name: u.booking.contactName, status: u.status, by: u.changedBy?.email ?? null, at: u.createdAt.toISOString() })),
      ...orders.map((u) => ({ kind: 'ORDER' as const, id: u.order.orderNumber, name: u.order.contactName, status: u.status, by: u.changedBy?.email ?? null, at: u.createdAt.toISOString() })),
      ...callbacks.map((c) => ({ kind: 'CALLBACK' as const, id: c.id, name: c.name, status: 'NEW', by: null, at: c.createdAt.toISOString() })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, RECENT);
  }

  async report(from: string, to: string): Promise<ReportResponse> {
    const timeZone = await this.settings.get('business.timezone');
    const [start, end] = [businessInstant(timeZone, from, '00:00'), businessInstant(timeZone, addDays(to, 1), '00:00')];
    const taken = { createdAt: { gte: start, lt: end } };
    const kept = { ...taken, status: { not: 'CANCELLED' as const } };
    const firstMonth = addMonths(to.slice(0, 7), 1 - MONTHS);
    const [days, months, bookings, cancelledBookings, orders, cancelledOrders, [packs], menus, products, outstanding] = await Promise.all([
      this.revenue('day', timeZone, from, to),
      this.revenue('month', timeZone, `${firstMonth}-01`, to),
      this.prisma.booking.aggregate({ where: kept, _count: true, _sum: { totalAmount: true, guestCount: true } }),
      this.prisma.booking.count({ where: { ...taken, status: 'CANCELLED' } }),
      this.prisma.snackOrder.aggregate({ where: kept, _count: true, _sum: { totalAmount: true } }),
      this.prisma.snackOrder.count({ where: { ...taken, status: 'CANCELLED' } }),
      this.prisma.$queryRaw<[{ count: number }]>`
        SELECT COALESCE(sum(i.quantity), 0)::int AS count FROM order_items i JOIN snack_orders o ON o.id = i.order_id
        WHERE o.status <> 'CANCELLED' AND o.created_at >= ${start} AND o.created_at < ${end}`,
      this.prisma.$queryRaw<{ name: string; bookings: number; guests: number; value: Prisma.Decimal }[]>`
        SELECT m.name, count(*)::int AS bookings, sum(b.guest_count)::int AS guests, sum(b.total_amount) AS value
        FROM bookings b JOIN catering_menus m ON m.id = b.menu_id
        WHERE b.status <> 'CANCELLED' AND b.created_at >= ${start} AND b.created_at < ${end}
        GROUP BY m.id, m.name ORDER BY bookings DESC, value DESC, m.name LIMIT 10`,
      this.prisma.$queryRaw<{ name: string; packs: number; value: Prisma.Decimal }[]>`
        SELECT i.product_name || ', ' || i.variant_label AS name, sum(i.quantity)::int AS packs, sum(i.line_total) AS value
        FROM order_items i JOIN snack_orders o ON o.id = i.order_id
        WHERE o.status <> 'CANCELLED' AND o.created_at >= ${start} AND o.created_at < ${end}
        GROUP BY 1 ORDER BY packs DESC, value DESC, name LIMIT 10`,
      this.outstanding(timeZone),
    ]);
    const allDays = Array.from({ length: (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 }, (_, i) => addDays(from, i));
    const allMonths = Array.from({ length: MONTHS }, (_, i) => addMonths(firstMonth, i));
    return {
      from,
      to,
      days: fill(allDays, days),
      months: fill(allMonths, months),
      bookings: { count: bookings._count, cancelled: cancelledBookings, guests: bookings._sum.guestCount ?? 0, value: money(bookings._sum.totalAmount ?? ZERO) },
      orders: { count: orders._count, cancelled: cancelledOrders, packs: packs.count, value: money(orders._sum.totalAmount ?? ZERO) },
      menus: menus.map((m) => ({ ...m, value: money(new Prisma.Decimal(m.value)) })),
      products: products.map((p) => ({ ...p, value: money(new Prisma.Decimal(p.value)) })),
      outstanding,
    };
  }

  /** A refund counts from the moment we ask for it, as in PaymentLedger. */
  private revenue(unit: 'day' | 'month' | 'year', timeZone: string, from: string, to: string): Promise<Sums[]> {
    const pattern = { day: 'YYYY-MM-DD', month: 'YYYY-MM', year: 'YYYY' }[unit];
    const signed = Prisma.sql`CASE t.type WHEN 'CHARGE' THEN t.amount ELSE -t.amount END`;
    return this.prisma.$queryRaw<Sums[]>`
      SELECT to_char(t.created_at AT TIME ZONE ${timeZone}, ${pattern}) AS period,
        COALESCE(sum(${signed}) FILTER (WHERE p.booking_id IS NOT NULL), 0) AS catering,
        COALESCE(sum(${signed}) FILTER (WHERE p.order_id IS NOT NULL), 0) AS snacks
      FROM payment_transactions t JOIN payments p ON p.id = t.payment_id
      WHERE (t.status = 'SUCCEEDED' OR (t.type = 'REFUND' AND t.status = 'PENDING'))
        AND t.created_at >= ${businessInstant(timeZone, from, '00:00')} AND t.created_at < ${businessInstant(timeZone, addDays(to, 1), '00:00')}
      GROUP BY 1 ORDER BY 1`;
  }

  private async outstanding(timeZone: string): Promise<OutstandingResponse[]> {
    const rows = await this.prisma.$queryRaw<{ reference: string; name: string; phone: string; date: Date; total: Prisma.Decimal; balance: Prisma.Decimal }[]>`
      SELECT * FROM (${owing(timeZone)}) owing ORDER BY date, reference LIMIT ${LONGEST_LIST}`;
    return rows.map((r) => ({ ...r, date: r.date.toISOString().slice(0, 10), total: money(new Prisma.Decimal(r.total)), balance: money(new Prisma.Decimal(r.balance)) }));
  }

  async search(text: string): Promise<SearchHitResponse[]> {
    const contains = { contains: text, mode: 'insensitive' as const };
    const phone = { contains: text.replace(/[\s-]/g, '') };
    const latest = { orderBy: { createdAt: 'desc' as const }, take: 5 };
    const [bookings, orders, customers] = await Promise.all([
      this.prisma.booking.findMany({ where: { OR: [{ bookingNumber: contains }, { contactName: contains }, { contactPhone: phone }] }, ...latest }),
      this.prisma.snackOrder.findMany({ where: { OR: [{ orderNumber: contains }, { contactName: contains }, { contactPhone: phone }] }, ...latest }),
      this.prisma.user.findMany({ where: { role: 'CUSTOMER', deletedAt: null, OR: [{ phone }, { profile: { fullName: contains } }, { profile: { contactEmail: contains } }] }, include: { profile: true }, ...latest }),
    ]);
    return [
      ...bookings.map((b) => ({ kind: 'BOOKING' as const, id: b.bookingNumber, title: b.bookingNumber, detail: `${b.contactName}, ${b.contactPhone}` })),
      ...orders.map((o) => ({ kind: 'ORDER' as const, id: o.orderNumber, title: o.orderNumber, detail: `${o.contactName}, ${o.contactPhone}` })),
      ...customers.map((c) => ({ kind: 'CUSTOMER' as const, id: c.id, title: c.profile?.fullName ?? c.phone ?? '', detail: c.phone ?? '' })),
    ];
  }
}

const owing = (timeZone: string) => Prisma.sql`
  SELECT booking_number AS reference, contact_name AS name, contact_phone AS phone, event_date AS date, total_amount AS total, total_amount - amount_paid AS balance
  FROM bookings WHERE status::text IN (${Prisma.join(AGREED_BOOKINGS)}) AND amount_paid < total_amount
  UNION ALL
  SELECT order_number, contact_name, contact_phone, (created_at AT TIME ZONE ${timeZone})::date, total_amount, total_amount - amount_paid
  FROM snack_orders WHERE status::text IN (${Prisma.join(AGREED_ORDERS)}) AND amount_paid < total_amount`;

const toEvent = (b: { bookingNumber: string; eventDate: Date; slot: 'LUNCH' | 'DINNER'; guestCount: number; menuName: string; contactName: string; city: string }): EventResponse => ({
  bookingNumber: b.bookingNumber,
  date: b.eventDate.toISOString().slice(0, 10),
  slot: b.slot,
  guestCount: b.guestCount,
  menuName: b.menuName,
  contactName: b.contactName,
  city: b.city,
});

/** `month` is YYYY-MM. */
export function addMonths(month: string, count: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Days without any payment are part of the picture too. */
function fill(periods: string[], rows: Sums[]): MoneyByPeriodResponse[] {
  const known = new Map(rows.map((r) => [r.period, r]));
  return periods.map((period) => {
    const row = known.get(period);
    return { period, catering: money(new Prisma.Decimal(row?.catering ?? 0)), snacks: money(new Prisma.Decimal(row?.snacks ?? 0)) };
  });
}
