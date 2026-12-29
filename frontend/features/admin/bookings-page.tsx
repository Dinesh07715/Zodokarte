"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { type Booking, deliveredText, STATUS_NAMES, SLOT_NAMES, totalText, type BookingStatus } from "@/features/booking/api";
import { PaymentState } from "@/features/payments/payment-state";
import { BookingDetails } from "@/features/booking/booking-details";
import { FoodInstructions } from "@/features/booking/food-instructions";
import { request } from "@/lib/browser-api";
import { longDate, mapLink, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { DeleteButton } from "./delete-button";
import { BookingSlip } from "./kitchen-slip";
import { MenuDecision } from "./menu-decision";
import { PaymentsFor } from "./payments-page";
import { ContactCustomer, ListFilter, NoteList, Pager, StatusChange, toQuery } from "./list-parts";
import { adminBooking, bookingList, useChange, useMayChange } from "./api";
import { LoadState } from "@/components/loading";
import { BookingSkeleton, RowsSkeleton } from "./skeletons";

const VIEWS = [
  { name: "All orders", status: "", menu: "", empty: "No bookings match." },
  { name: "Pending orders", status: "PENDING", menu: "", empty: "No order is waiting for an answer." },
  { name: "Pending approval", status: "", menu: "WAITING", empty: "No customer menu is waiting for your approval." },
  { name: "Customized menus", status: "", menu: "CHANGED", empty: "No customer has made their own menu yet." },
];

export function BookingsPage() {
  const [view, setView] = useState(VIEWS[1]!);
  const [filter, setFilter] = useState({ status: view.status, menu: view.menu, search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "bookings", filter], queryFn: () => request(bookingList, "GET", `/admin/bookings?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Bookings" />
      <div role="group" aria-label="Which orders" className="mb-6 flex flex-wrap gap-2">
        {VIEWS.map((one) => (
          <button
            key={one.name}
            type="button"
            aria-pressed={one === view}
            onClick={() => {
              setView(one);
              setFilter({ ...filter, status: one.status, menu: one.menu, page: "1" });
            }}
            className="min-h-11 rounded-full border border-green px-4 font-medium text-green hover:bg-sand aria-pressed:bg-green aria-pressed:text-white"
          >
            {one.name}
          </button>
        ))}
      </div>
      <ListFilter filter={filter} statuses={view === VIEWS[0] ? STATUS_NAMES : undefined} onChange={setFilter} />
      <LoadState query={query} label="bookings">
        <RowsSkeleton />
      </LoadState>
      {query.data?.bookings.length === 0 && <p className="text-lg">{filter.search ? "No bookings match." : view.empty}</p>}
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
                {b.menuName}, {totalText(b)}
              </p>
              <p className="text-muted">
                {b.contactName}, {phoneNumber(b.contactPhone)}
              </p>
            </div>
            <div>
              <p className="font-semibold text-terracotta">{STATUS_NAMES[b.status]}</p>
              {b.isMenuWaiting && <p className="font-semibold">{b.isPriceOpen ? "Set the price of this menu" : "Menu changes to approve"}</p>}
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
  if (delivery.charge === null) return "The delivery charge was not known when this was booked, so it is not in the total.";
  return Number(delivery.charge) === 0 ? "Delivery is free for this booking." : `The total includes ${rupees(delivery.charge)} for delivery.`;
}

/** Nobody knew the distance, so the customer was told that the charge follows. It can be set once. */
function DeliveryCharge({ busy, error, onSave }: { busy: boolean; error: unknown; onSave: (charge: string) => void }) {
  const [charge, setCharge] = useState("");
  return (
    <form
      aria-labelledby="delivery-charge-title"
      className="mb-10 max-w-3xl space-y-4 rounded-lg border-2 border-terracotta bg-white p-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(charge.trim());
      }}
    >
      <div>
        <h2 id="delivery-charge-title" className="text-2xl text-green">Delivery charge not set</h2>
        <p className="mt-1">The road distance was not known when this was booked. Look it up, agree the charge with the customer and enter it. It is added to the total, and cannot be changed afterwards.</p>
      </div>
      <TextField className="max-w-xs" label="Delivery charge, in ₹" inputMode="decimal" required pattern="\s*(?!0+(\.0+)?\s*$)[0-9]{1,8}(\.[0-9]{1,2})?\s*" title="An amount above 0, such as 250 or 250.50" value={charge} onChange={(e) => setCharge(e.target.value)} />
      <ErrorNotice error={error} />
      <Button type="submit" busy={busy}>
        Add to the total
      </Button>
    </form>
  );
}

export function AdminBookingPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  const path = `/admin/bookings/${encodeURIComponent(number)}` as const;
  const queryKey = ["admin", "booking", number];
  const query = useQuery({ queryKey, queryFn: () => request(adminBooking, "GET", path) });
  const mayChange = useMayChange();
  const status = useChange(adminBooking, queryKey);
  const menu = useChange(adminBooking, queryKey);
  const delivery = useChange(adminBooking, queryKey);
  const addNote = useChange(adminBooking, queryKey);

  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/bookings">All bookings</TextLink>
        <AdminTitle title={number} />
        <LoadState query={query} label="booking details">
          <BookingSkeleton />
        </LoadState>
      </>
    );
  }
  const booking = query.data;
  const isDeliveryOpen = mayChange && booking.status === "PENDING" && booking.price.delivery?.charge === null;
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
        {isDeliveryOpen && "Set the delivery charge below before you ask for payment or confirm. It is not in the total yet. "}
        {booking.status === "PENDING" && !booking.isMenuWaiting && "Ask for payment, and the booking is confirmed as soon as it is paid. Or confirm without it. Confirming checks the date and the price again."}
        {booking.status === "AWAITING_PAYMENT" && "The payment confirms this booking by itself. If it is paid and still waiting, the date was closed meanwhile."}
      </StatusChange>
      {mayChange && booking.status === "CANCELLED" && (
        <div className="mb-8 flex">
          <DeleteButton name={`booking ${booking.bookingNumber}`} path={path} backTo="/admin/bookings">
            The customer no longer sees it either. A booking with a payment cannot be deleted: it belongs to your records.
          </DeleteButton>
        </div>
      )}
      <BookingSlip booking={booking} />
      <ContactCustomer {...booking.contact} about={`booking ${booking.bookingNumber}`} />
      {isDeliveryOpen && <DeliveryCharge busy={delivery.isPending} error={delivery.error} onSave={(charge) => delivery.mutate({ method: "POST", path: `${path}/delivery-charge`, body: { charge } })} />}
      <MenuDecision booking={booking} busy={menu.isPending} error={menu.error} onDecide={(body, done) => menu.mutate({ method: "POST", path: `${path}/menu-request`, body }, { onSuccess: done })} />
      <BookingDetails booking={booking} />
      <p className="mt-8">{typeof booking.distanceKm === "number" ? `${booking.distanceKm} km by road from your kitchen.` : "The road distance is not known."} {deliveryNote(booking.price.delivery)}</p>
      <PaymentsFor reference={booking.bookingNumber} balance={booking.status === "CANCELLED" || booking.isPriceOpen ? "0" : booking.balanceAmount} queryKey={queryKey} />
      <p className="mt-8"><TextLink href={mapLink(booking.venue)}>Open the address in Google Maps</TextLink></p>
      <NoteList notes={booking.notes} busy={addNote.isPending} error={addNote.error} onAdd={(body, done) => addNote.mutate({ method: "POST", path: `${path}/notes`, body: { body } }, { onSuccess: done })} />
    </>
  );
}
