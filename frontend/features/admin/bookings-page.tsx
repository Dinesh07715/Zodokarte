"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { ErrorNotice, Loading } from "@/components/form";
import { TextLink } from "@/components/section";
import { type Booking, deliveredText, STATUS_NAMES, SLOT_NAMES, type BookingStatus } from "@/features/booking/api";
import { PaymentState } from "@/features/payments/payment-state";
import { BookingDetails } from "@/features/booking/booking-details";
import { FoodInstructions } from "@/features/booking/food-instructions";
import { request } from "@/lib/browser-api";
import { longDate, mapLink, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { MenuDecision } from "./menu-decision";
import { PaymentsFor } from "./payments-page";
import { ContactCustomer, ListFilter, NoteList, Pager, StatusChange, toQuery } from "./list-parts";
import { adminBooking, bookingList, useChange } from "./api";

export function BookingsPage() {
  const [filter, setFilter] = useState({ status: "PENDING", search: "", page: "1" });
    const query = useQuery({ queryKey: ["admin", "bookings", filter], queryFn: () => request(bookingList, "GET", `/admin/bookings?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Bookings" />
      <ListFilter filter={filter} statuses={STATUS_NAMES} onChange={setFilter} />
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
                {SLOT_NAMES[b.slot]}{b.deliverySlot && `, ${deliveredText(b.deliverySlot)}`}, {b.guestCount} guests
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
              {b.isMenuWaiting && <p className="font-semibold">Menu changes to approve</p>}
              <PaymentState {...b} isCancelled={b.status === "CANCELLED"} />
              <p className="text-muted">{b.bookingNumber}</p>
            </div>
          </li>
        ))}
      </ul>
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

const ACTIONS: Partial<Record<BookingStatus, string>> = {
  AWAITING_PAYMENT: "Ask for payment",
  CONFIRMED: "Confirm booking",
  PREPARING: "Start preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Mark as delivered",
  CANCELLED: "Cancel booking",
};

function deliveryNote(delivery: Booking["price"]["delivery"]) {
  if (!delivery) return "Delivery is included in the price.";
  if (delivery.charge === null) return "The delivery charge was not known when this was booked, so it is not in the total. Agree it with the customer.";
  return Number(delivery.charge) === 0 ? "Delivery is free for this booking." : `The total includes ${rupees(delivery.charge)} for delivery.`;
}

export function AdminBookingPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  const path = `/admin/bookings/${encodeURIComponent(number)}` as const;
  const queryKey = ["admin", "booking", number];
  const query = useQuery({ queryKey, queryFn: () => request(adminBooking, "GET", path) });
  const status = useChange(adminBooking, queryKey);
  const menu = useChange(adminBooking, queryKey);
  const addNote = useChange(adminBooking, queryKey);

  if (query.isPending) return <Loading />;
  if (!query.data) return <ErrorNotice error={query.error} />;
  const booking = query.data;
  return (
    <>
      <TextLink href="/admin/bookings">All bookings</TextLink>
      <AdminTitle title={booking.bookingNumber}>
        <p>{STATUS_NAMES[booking.status]}</p>
      </AdminTitle>
      <div className="mb-8 empty:hidden">
        <FoodInstructions needs={booking.needs} audience="kitchen" />
      </div>
      <StatusChange statuses={booking.nextStatuses} actions={ACTIONS} busy={status.isPending} error={status.error} onChange={(body, done) => status.mutate({ method: "PATCH", path: `${path}/status`, body }, { onSuccess: done })}>
        {booking.status === "PENDING" && !booking.isMenuWaiting && "Ask for payment, and the booking is confirmed as soon as it is paid. Or confirm without it. Confirming checks the date and the price again."}
        {booking.status === "AWAITING_PAYMENT" && "The payment confirms this booking by itself. If it is paid and still waiting, the date was closed meanwhile."}
      </StatusChange>
      <ContactCustomer {...booking.contact} about={`booking ${booking.bookingNumber}`} />
      <MenuDecision booking={booking} busy={menu.isPending} error={menu.error} onDecide={(body, done) => menu.mutate({ method: "POST", path: `${path}/menu-request`, body }, { onSuccess: done })} />
      <BookingDetails booking={booking} />
      <p className="mt-8">{typeof booking.distanceKm === "number" ? `${booking.distanceKm} km by road from your kitchen.` : "The road distance is not known."} {deliveryNote(booking.price.delivery)}</p>
      <PaymentsFor reference={booking.bookingNumber} balance={booking.status === "CANCELLED" ? "0" : booking.balanceAmount} queryKey={queryKey} />
      <p className="mt-8"><TextLink href={mapLink(booking.venue)}>Open the address in Google Maps</TextLink></p>
      <NoteList notes={booking.notes} busy={addNote.isPending} error={addNote.error} onAdd={(body, done) => addNote.mutate({ method: "POST", path: `${path}/notes`, body: { body } }, { onSuccess: done })} />
    </>
  );
}
