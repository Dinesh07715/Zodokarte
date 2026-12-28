"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { z } from "zod";
import { TextLink } from "@/components/section";
import { SLOT_NAMES, SLOTS, STATUS_NAMES, type BookingStatus } from "@/features/booking/api";
import { ORDER_STATUS_NAMES, type OrderStatus } from "@/features/orders/api";
import { request } from "@/lib/browser-api";
import { dateTime, longDate, rupees } from "@/lib/format";
import { AdminTitle, WaitingList } from "./admin-shell";
import { useAttention } from "./api";
import { LoadState } from "@/components/loading";
import { Lines } from "@/components/skeletons";
import { DashboardSkeleton } from "./skeletons";

const event = z.object({ bookingNumber: z.string(), date: z.iso.date(), slot: z.enum(SLOTS), guestCount: z.number(), menuName: z.string(), contactName: z.string(), city: z.string() });
const dashboard = z.object({
  today: z.iso.date(),
  bookings: z.object({ total: z.number(), pending: z.number(), confirmed: z.number() }),
  orders: z.object({ total: z.number(), open: z.number() }),
  money: z.object({ revenueThisMonth: z.string(), revenueTotal: z.string(), outstanding: z.string() }).nullable(),
  todaysEvents: z.array(event),
  upcoming: z.array(event),
  activity: z.array(z.object({ kind: z.enum(["BOOKING", "ORDER", "CALLBACK"]), id: z.string(), name: z.string(), status: z.string(), by: z.string().nullable(), at: z.string() })),
});
type Activity = z.output<typeof dashboard>["activity"][number];

export function DashboardPage() {
  const waiting = useAttention();
  const query = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => request(dashboard, "GET", "/admin/dashboard"), refetchInterval: 60_000, refetchOnMount: "always" });
  if (!query.data) {
    return (
      <>
        <AdminTitle title="Dashboard" />
        <LoadState query={query} label="the dashboard">
          <DashboardSkeleton />
        </LoadState>
      </>
    );
  }
  const { today, bookings, orders, money, todaysEvents, upcoming, activity } = query.data;
  return (
    <>
      <AdminTitle title="Dashboard">
        <p>{longDate(today)}</p>
      </AdminTitle>
      <div className="mb-12 grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg bg-sand p-6">
          <h2 className="mb-2 text-2xl text-green">Waiting for you</h2>
          <LoadState query={waiting} label="what is waiting">
            <Lines />
          </LoadState>
          {waiting.data && <WaitingList waiting={waiting.data} />}
        </section>
        <section className="rounded-lg bg-green p-6 text-white [&_:focus-visible]:outline-white">
          <h2 className="mb-2 text-2xl">Today’s events</h2>
          {todaysEvents.length === 0 ? <p>No confirmed events today.</p> : <Events events={todaysEvents} />}
        </section>
      </div>

      <dl className="mb-12 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
        <Figure term="Pending bookings" value={bookings.pending} />
        <Figure term="Confirmed bookings" value={bookings.confirmed} />
        <Figure term="All bookings" value={bookings.total} />
        <Figure term="Snack orders" value={orders.total} note={`${orders.open} not yet delivered`} />
        {money && (
          <>
            <Figure term="Revenue this month" value={rupees(money.revenueThisMonth)} />
            <Figure term="Total revenue" value={rupees(money.revenueTotal)} />
            <Figure term="Still to be paid" value={rupees(money.outstanding)} note="On confirmed bookings and accepted orders" />
          </>
        )}
      </dl>

      <div className="grid gap-12 lg:grid-cols-2">
        <Block title="Upcoming bookings">{upcoming.length === 0 ? <p>No confirmed bookings after today.</p> : <Events events={upcoming} withDate />}</Block>
        <Block title="Recent activity">
          {activity.length === 0 && <p>Nothing has happened yet.</p>}
          <ul className="divide-y divide-line">
            {activity.map((entry, i) => (
              <li key={i} className="py-3">
                <Link href={hrefOf(entry)} className="font-semibold text-green hover:underline">
                  {entry.kind === "CALLBACK" ? "Callback request" : entry.id}
                </Link>{" "}
                {textOf(entry)}
                <span className="block text-muted">
                  {entry.name}, {dateTime(entry.at)}
                  {entry.by && `, by ${entry.by}`}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      </div>
      {money && (
        <p className="mt-10">
          <TextLink href="/admin/reports">See the reports</TextLink>
        </p>
      )}
    </>
  );
}

const hrefOf = ({ kind, id }: Activity) => `/admin/${{ BOOKING: "bookings", ORDER: "orders", CALLBACK: "callbacks" }[kind]}/${id}`;
const textOf = ({ kind, status }: Activity) => {
  if (kind === "CALLBACK") return "received";
  return (kind === "BOOKING" ? STATUS_NAMES[status as BookingStatus] : ORDER_STATUS_NAMES[status as OrderStatus]).toLowerCase();
};

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-3 text-2xl text-green">{title}</h2>
    {children}
  </section>
);

const Figure = ({ term, value, note }: { term: string; value: string | number; note?: string }) => (
  <div className="border-t border-line pt-3">
    <dt className="text-muted">{term}</dt>
    <dd>
      <span className="block font-display text-3xl text-green">{value}</span>
      {note}
    </dd>
  </div>
);

const Events = ({ events, withDate }: { events: z.output<typeof event>[]; withDate?: boolean }) => (
  <ul className="divide-y divide-line">
    {events.map((e) => (
      <li key={e.bookingNumber} className="py-3">
        <Link href={`/admin/bookings/${e.bookingNumber}`} className="font-semibold underline underline-offset-4">
          {withDate ? `${longDate(e.date)}, ${SLOT_NAMES[e.slot].toLowerCase()}` : SLOT_NAMES[e.slot]}
        </Link>
        <span className="block">
          {e.menuName} for {e.guestCount} guests. {e.contactName}, {e.city}
        </span>
      </li>
    ))}
  </ul>
);
