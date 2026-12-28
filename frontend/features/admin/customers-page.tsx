"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { TextLink } from "@/components/section";
import { DetailBlock } from "@/components/details";
import { useSession } from "@/features/auth/api";
import { SLOT_NAMES, STATUS_NAMES, totalText } from "@/features/booking/api";
import { ORDER_STATUS_NAMES } from "@/features/orders/api";
import { request } from "@/lib/browser-api";
import { dateTime, longDate, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { adminCustomer, customerList, useChange } from "./api";
import { ContactCustomer, ListFilter, Pager, toQuery } from "./list-parts";
import { LoadState } from "@/components/loading";
import { CustomerSkeleton, RowsSkeleton } from "./skeletons";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function CustomersPage() {
  const [filter, setFilter] = useState({ status: "", search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "customers", filter], queryFn: () => request(customerList, "GET", `/admin/customers?${toQuery(filter)}`) });
  return (
    <>
      <AdminTitle title="Customers">
        <p>Everyone who has signed in with a mobile number, newest first.</p>
      </AdminTitle>
      <ListFilter filter={filter} statuses={{ ACTIVE: "Active", SUSPENDED: "Suspended" }} searchLabel="Name, phone or email" onChange={setFilter} />
      <LoadState query={query} label="customers">
        <RowsSkeleton />
      </LoadState>
      {query.data?.customers.length === 0 && <p className="text-lg">No customers match.</p>}
      <ul className="divide-y divide-line">
        {query.data?.customers.map((c) => (
          <li key={c.id} className="grid gap-x-6 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
            <div>
              <Link href={`/admin/customers/${c.id}`} className="text-lg font-semibold text-green hover:underline">
                {c.name ?? "No name yet"}
              </Link>
              {c.status === "SUSPENDED" && <p className="font-semibold text-terracotta">Suspended</p>}
            </div>
            <div>
              <p>{c.phone && phoneNumber(c.phone)}</p>
              <p className="text-muted">{c.email}</p>
            </div>
            <p>
              {count(c.bookingCount, "booking")}, {count(c.orderCount, "snack order")}
            </p>
          </li>
        ))}
      </ul>
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

export function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const path = `/admin/customers/${encodeURIComponent(id)}` as const;
  const queryKey = ["admin", "customer", id];
  const query = useQuery({ queryKey, queryFn: () => request(adminCustomer, "GET", path) });
  const change = useChange(adminCustomer, queryKey);
  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/customers">All customers</TextLink>
        <LoadState query={query} label="customer details">
          <CustomerSkeleton />
        </LoadState>
      </>
    );
  }
  const c = query.data;
  const isSuspended = c.status === "SUSPENDED";
  return (
    <>
      <TextLink href="/admin/customers">All customers</TextLink>
      <AdminTitle title={c.name ?? "No name yet"}>{isSuspended && <p className="font-semibold text-terracotta">Suspended: cannot sign in, book or order online.</p>}</AdminTitle>
      {c.phone && <ContactCustomer name={c.name} phone={c.phone} email={c.email} />}
      <div className="grid gap-8 lg:grid-cols-2">
        <DetailBlock title="Profile">
          <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">Phone</dt>
            <dd>{c.phone && phoneNumber(c.phone)}</dd>
            <dt className="text-muted">Email</dt>
            <dd className="break-words">{c.email ?? "Not given"}</dd>
            <dt className="text-muted">First sign-in</dt>
            <dd>{dateTime(c.since)}</dd>
            <dt className="text-muted">Last sign-in</dt>
            <dd>{c.lastSignIn ? dateTime(c.lastSignIn) : "Not known"}</dd>
          </dl>
        </DetailBlock>
        <DetailBlock title="Saved addresses">
          {c.addresses.length === 0 && <p>None.</p>}
          <ul className="space-y-2">
            {c.addresses.map((address) => (
              <li key={address}>{address}</li>
            ))}
          </ul>
        </DetailBlock>
        <DetailBlock title={`Bookings (${c.bookingCount})`}>
          {c.bookings.length === 0 && <p>None yet.</p>}
          <ul className="divide-y divide-line">
            {c.bookings.map((b) => (
              <li key={b.bookingNumber} className="py-3">
                <Link href={`/admin/bookings/${b.bookingNumber}`} className="font-semibold text-green hover:underline">
                  {longDate(b.eventDate)}, {SLOT_NAMES[b.slot].toLowerCase()}
                </Link>
                <span className="block">
                  {b.menuName}, {b.guestCount} guests, {totalText(b)}. {STATUS_NAMES[b.status]}
                </span>
              </li>
            ))}
          </ul>
          {c.bookingCount > c.bookings.length && <p className="text-muted">The latest {c.bookings.length}.</p>}
        </DetailBlock>
        <DetailBlock title={`Snack orders (${c.orderCount})`}>
          {c.orders.length === 0 && <p>None yet.</p>}
          <ul className="divide-y divide-line">
            {c.orders.map((o) => (
              <li key={o.orderNumber} className="py-3">
                <Link href={`/admin/orders/${o.orderNumber}`} className="font-semibold text-green hover:underline">
                  {o.orderNumber}
                </Link>
                <span className="block">
                  {dateTime(o.placedAt)}, {rupees(o.totalAmount)}. {ORDER_STATUS_NAMES[o.status]}
                </span>
              </li>
            ))}
          </ul>
          {c.orderCount > c.orders.length && <p className="text-muted">The latest {c.orders.length}.</p>}
        </DetailBlock>
      </div>
      {isOwner && (
        <section className="mt-10 max-w-3xl space-y-4 rounded-lg bg-sand p-6">
          <h2 className="text-2xl text-green">{isSuspended ? "Let them in again" : "Suspend this account"}</h2>
          <p>{isSuspended ? "They can then sign in, book and order as before." : "They are signed out everywhere and cannot sign in. Their bookings and orders stay as they are."}</p>
          <Button variant={isSuspended ? "primary" : "danger"} busy={change.isPending} onClick={() => change.mutate({ method: "PATCH", path: `${path}/status`, body: { status: isSuspended ? "ACTIVE" : "SUSPENDED" } })}>
            {isSuspended ? "Reactivate account" : "Suspend account"}
          </Button>
          <ErrorNotice error={change.error} />
        </section>
      )}
    </>
  );
}
