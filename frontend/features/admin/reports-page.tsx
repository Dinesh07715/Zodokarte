"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { Button, TextField } from "@/components/form";
import { request } from "@/lib/browser-api";
import { kitchenDay, longDate, monthName, phoneNumber, rupees, shiftMonth, shortDate } from "@/lib/format";
import { adminPath } from "@/lib/navigation";
import { AdminTitle } from "./admin-shell";
import { MoneyChart } from "./chart";
import { LoadState } from "@/components/loading";
import { ReportsSkeleton } from "./skeletons";

const moneyRow = z.object({ period: z.string(), catering: z.string().transform(Number), snacks: z.string().transform(Number) });
const report = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.array(moneyRow),
  months: z.array(moneyRow),
  bookings: z.object({ count: z.number(), cancelled: z.number(), guests: z.number(), value: z.string() }),
  orders: z.object({ count: z.number(), cancelled: z.number(), packs: z.number(), value: z.string() }),
  menus: z.array(z.object({ name: z.string(), bookings: z.number(), guests: z.number(), value: z.string() })),
  products: z.array(z.object({ name: z.string(), packs: z.number(), value: z.string() })),
  outstanding: z.array(z.object({ reference: z.string(), name: z.string(), phone: z.string(), date: z.iso.date(), total: z.string(), balance: z.string() })),
});

/** More columns than this can no longer be told apart. */
const MOST_DAYS = 93;

function namedRanges() {
  const today = kitchenDay();
  const month = today.slice(0, 7);
  const lastOf = (m: string) => new Date(Date.parse(`${shiftMonth(m, 1)}-01`) - 86_400_000).toISOString().slice(0, 10);
  return [
    { name: "This month", from: `${month}-01`, to: today },
    { name: "Last month", from: `${shiftMonth(month, -1)}-01`, to: lastOf(shiftMonth(month, -1)) },
    { name: "Last 90 days", from: kitchenDay(-89), to: today },
    { name: "This year", from: `${today.slice(0, 4)}-01-01`, to: today },
  ];
}

export function ReportsPage() {
  const ranges = namedRanges();
  const [{ from, to }, setRange] = useState({ from: ranges[0]!.from, to: ranges[0]!.to });
  const query = useQuery({ queryKey: ["admin", "reports", from, to], queryFn: () => request(report, "GET", `/admin/reports?from=${from}&to=${to}`), placeholderData: keepPreviousData });
  const data = query.data;
  return (
    <>
      <AdminTitle title="Reports">
        <p>Revenue is money received less money sent back, on the day it moved. Bookings and orders count on the day they were made.</p>
      </AdminTitle>
      <div className="mb-8 flex flex-wrap items-end gap-3">
        {ranges.map((range) => (
          <Button key={range.name} variant={range.from === from && range.to === to ? "primary" : "secondary"} aria-pressed={range.from === from && range.to === to} onClick={() => setRange(range)}>
            {range.name}
          </Button>
        ))}
        <TextField label="From" type="date" max={to} value={from} onChange={(e) => e.target.value && setRange({ from: e.target.value, to })} />
        <TextField label="Until" type="date" min={from} value={to} onChange={(e) => e.target.value && setRange({ from, to: e.target.value })} />
      </div>
      <LoadState query={query} label="reports">
        <ReportsSkeleton />
      </LoadState>
      {data && (
        <div className={`space-y-12 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
          <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            <Total term="Catering bookings" value={data.bookings.count} detail={`${data.bookings.guests} guests, worth ${rupees(data.bookings.value)}. ${data.bookings.cancelled} more were cancelled.`} />
            <Total term="Snack orders" value={data.orders.count} detail={`${data.orders.packs} packs, worth ${rupees(data.orders.value)}. ${data.orders.cancelled} more were cancelled.`} />
          </dl>
          {data.days.length > MOST_DAYS ? <p className="text-lg">Choose three months or less to see revenue day by day.</p> : <MoneyChart title="Revenue by day" rows={data.days} nameOf={longDate} tickOf={(day) => shortDate(day).replace(/^\w+, /, "")} />}
          <MoneyChart title={`Revenue by month, up to ${monthName(data.to.slice(0, 7))}`} rows={data.months} nameOf={monthName} tickOf={(month) => monthName(month).slice(0, 3)} />
          <div className="grid gap-12 xl:grid-cols-2">
            <Ranking title="Popular menus" unit="Bookings" none="No bookings in this time." rows={data.menus.map((m) => ({ name: m.name, count: m.bookings, more: `${m.guests} guests, ${rupees(m.value)}` }))} />
            <Ranking title="Popular snacks" unit="Packs" none="No snack orders in this time." rows={data.products.map((p) => ({ name: p.name, count: p.packs, more: rupees(p.value) }))} />
          </div>
          <Block title="Payments still open now">
            {data.outstanding.length === 0 ? (
              <p>Every confirmed booking and accepted order is paid.</p>
            ) : (
              <div tabIndex={0} role="region" aria-label="Payments still open" className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left">
                  <thead className="text-muted">
                    <tr>
                      {["Number", "Customer", "Event or order date", "Total", "Still open"].map((name, i) => (
                        <th key={name} scope="col" className={`py-2 font-medium ${i > 2 ? "text-right" : ""}`}>{name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.outstanding.map((o) => (
                      <tr key={o.reference} className="border-t border-line">
                        <th scope="row" className="py-2.5 font-semibold text-green">
                          <Link href={adminPath(o.reference)} className="hover:underline">{o.reference}</Link>
                        </th>
                        <td>{o.name}, {phoneNumber(o.phone)}</td>
                        <td>{shortDate(o.date)}</td>
                        <td className="text-right tabular-nums">{rupees(o.total)}</td>
                        <td className="text-right font-semibold tabular-nums">{rupees(o.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Block>
        </div>
      )}
    </>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-3 text-2xl text-green">{title}</h2>
    {children}
  </section>
);

const Total = ({ term, value, detail }: { term: string; value: number; detail: string }) => (
  <div className="border-t border-line pt-4">
    <dt className="text-lg text-muted">{term}</dt>
    <dd>
      <span className="block font-display text-4xl text-green">{value}</span>
      {detail}
    </dd>
  </div>
);

function Ranking({ title, unit, none, rows }: { title: string; unit: string; none: string; rows: { name: string; count: number; more: string }[] }) {
  const most = Math.max(...rows.map((r) => r.count));
  return (
    <Block title={title}>
      {rows.length === 0 ? (
        <p>{none}</p>
      ) : (
        <table className="w-full text-left">
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-2 font-medium">Name</th>
              <th scope="col" className="w-1/2 font-medium">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-line align-top">
                <th scope="row" className="py-2.5 pr-4 font-normal">
                  {r.name}
                  <span className="block text-muted">{r.more}</span>
                </th>
                <td className="py-3">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="h-4 rounded-r-sm bg-catering" style={{ width: `${(r.count / most) * 80}%` }} />
                    {r.count}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Block>
  );
}
