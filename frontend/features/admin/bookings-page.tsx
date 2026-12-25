"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { Button, ErrorNotice, Loading, Select, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { STATUS_NAMES, STATUSES, SLOT_NAMES, type BookingStatus } from "@/features/booking/api";
import { BookingDetails } from "@/features/booking/booking-details";
import { request } from "@/lib/browser-api";
import { dateTime, longDate, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { adminBooking, bookingList, useChange } from "./api";

export function BookingsPage() {
  const [filter, setFilter] = useState({ status: "PENDING", search: "", page: "1" });
  const [searchText, setSearchText] = useState("");
  const params = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
  const query = useQuery({ queryKey: ["admin", "bookings", filter], queryFn: () => request(bookingList, "GET", `/admin/bookings?${params}`), refetchInterval: 60_000 });
  const page = Number(filter.page);
  return (
    <>
      <AdminTitle title="Bookings" />
      <form
        className="mb-8 flex flex-wrap items-end gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setFilter({ ...filter, search: searchText.trim(), page: "1" });
        }}
      >
        <Select label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value, page: "1" })}>
          <option value="">All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_NAMES[s]}
            </option>
          ))}
        </Select>
        <TextField label="Number, name or phone" type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {query.isPending && <Loading />}
      <ErrorNotice error={query.error} />
      {query.data?.bookings.length === 0 && <p className="text-lg">No bookings match.</p>}
      <ul className="divide-y divide-line">
        {query.data?.bookings.map((b) => (
          <li key={b.bookingNumber} className="grid gap-x-6 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
            <div>
              <Link href={`/admin/bookings/${b.bookingNumber}`} className="text-lg font-semibold text-green hover:underline">
                {longDate(b.eventDate)}
              </Link>
              <p>
                {SLOT_NAMES[b.slot]}, {b.guestCount} guests
              </p>
            </div>
            <div>
              <p>
                {b.menuName}, {rupees(b.totalAmount)}
              </p>
              <p className="text-muted">
                {b.contactName}, {phoneNumber(b.contactPhone)}
              </p>
            </div>
            <div>
              <p className="font-semibold text-terracotta">{STATUS_NAMES[b.status]}</p>
              <p className="text-muted">{b.bookingNumber}</p>
            </div>
          </li>
        ))}
      </ul>
      {query.data && query.data.total > query.data.pageSize && (
        <div className="mt-6 flex items-center gap-4">
          <Button variant="secondary" disabled={page === 1} onClick={() => setFilter({ ...filter, page: String(page - 1) })}>
            Previous
          </Button>
          <span>
            Page {page} of {Math.ceil(query.data.total / query.data.pageSize)}
          </span>
          <Button variant="secondary" disabled={page * query.data.pageSize >= query.data.total} onClick={() => setFilter({ ...filter, page: String(page + 1) })}>
            Next
          </Button>
        </div>
      )}
    </>
  );
}

const ACTIONS: Partial<Record<BookingStatus, string>> = {
  CONFIRMED: "Confirm booking",
  PREPARING: "Start preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Mark as delivered",
  CANCELLED: "Cancel booking",
};

export function AdminBookingPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  const path = `/admin/bookings/${encodeURIComponent(number)}` as const;
  const queryKey = ["admin", "booking", number];
  const query = useQuery({ queryKey, queryFn: () => request(adminBooking, "GET", path) });
  const status = useChange(adminBooking, queryKey);
  const addNote = useChange(adminBooking, queryKey);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");

  if (query.isPending) return <Loading />;
  if (!query.data) return <ErrorNotice error={query.error} />;
  const booking = query.data;
  return (
    <>
      <TextLink href="/admin/bookings">All bookings</TextLink>
      <AdminTitle title={booking.bookingNumber}>
        <p>{STATUS_NAMES[booking.status]}</p>
      </AdminTitle>
      {booking.nextStatuses.length > 0 && (
        <section aria-label="Change status" className="mb-10 max-w-3xl space-y-4 rounded-lg bg-sand p-6">
          <TextField label="Message to the customer" hint="Optional, but needed to cancel. It appears in their timeline." value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex flex-wrap gap-3">
            {booking.nextStatuses.map((next) => (
              <Button
                key={next}
                variant={next === "CANCELLED" ? "danger" : "primary"}
                disabled={next === "CANCELLED" && !message.trim()}
                busy={status.isPending}
                onClick={() => status.mutate({ method: "PATCH", path: `${path}/status`, body: { status: next, note: message } }, { onSuccess: () => setMessage("") })}
              >
                {ACTIONS[next] ?? STATUS_NAMES[next]}
              </Button>
            ))}
          </div>
          {booking.status === "PENDING" && <p className="text-muted">Confirming checks the date and the price again. Online payment is not connected yet, so arrange the advance with the customer first.</p>}
          <ErrorNotice error={status.error} />
        </section>
      )}
      <BookingDetails booking={booking} />
      <section className="mt-10 max-w-3xl border-t border-line pt-6">
        <h2 className="mb-3 text-2xl text-green">Internal notes</h2>
        <ul className="mb-5 space-y-3">
          {booking.notes.map((n, i) => (
            <li key={i}>
              <p className="whitespace-pre-line">{n.body}</p>
              <p className="text-muted">
                {n.author ?? "Former staff"}, {dateTime(n.at)}
              </p>
            </li>
          ))}
        </ul>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            addNote.mutate({ method: "POST", path: `${path}/notes`, body: { body: note } }, { onSuccess: () => setNote("") });
          }}
        >
          <TextArea label="New note" hint="Customers never see these." rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!note.trim()} busy={addNote.isPending}>
            Add note
          </Button>
          <ErrorNotice error={addNote.error} />
        </form>
      </section>
    </>
  );
}
