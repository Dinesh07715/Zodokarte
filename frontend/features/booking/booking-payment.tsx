"use client";

import { LoadState } from "@/components/loading";
import { ButtonBar, Card, Lines } from "@/components/skeletons";
import { useDue } from "@/features/payments/api";
import { PaymentPanel } from "@/features/payments/payment-panel";
import { paymentStatus } from "@/features/payments/payment-state";
import { rupees } from "@/lib/format";
import { hasAdvance, type Booking } from "./api";

/** All that concerns money, whether or not something is due. Every amount comes from the API. */
export function BookingPayment({ booking, queryKey }: { booking: Booking; queryKey: unknown[] }) {
  const due = useDue(booking.bookingNumber, false);
  const isCancelled = booking.status === "CANCELLED";
  const rows = [
    ["Booking number", booking.bookingNumber],
    ["Payment status", paymentStatus({ ...booking, advanceAmount: booking.price.advanceAmount, isCancelled })],
    ["Booking total", booking.isPriceOpen ? "Not set yet" : rupees(booking.totalAmount)],
    ...(hasAdvance(booking.price) ? [["Advance", rupees(booking.price.advanceAmount)]] : []),
    ["Paid so far", rupees(booking.amountPaid)],
    ...(isCancelled || booking.isPriceOpen ? [] : [["Left to pay", rupees(booking.balanceAmount)]]),
    ...(due.data && !isCancelled ? [["To pay now", rupees(due.data.amount ?? 0)]] : []),
  ];
  const isOwed = !isCancelled && (booking.isPriceOpen || Number(booking.balanceAmount) > 0);
  return (
    <section id="payment" aria-labelledby="payment-title" className="scroll-mt-24 space-y-6">
      <div>
        <h2 id="payment-title" className="mb-4 text-2xl text-green">Payment details</h2>
        <dl className="grid max-w-2xl grid-cols-[1fr_auto] gap-x-6 gap-y-2">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted">{name}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {!due.data && (isOwed || due.error) && (
        <LoadState query={due} label="what is to be paid">
          <div className="max-w-2xl">
            <Card>
              <Lines />
              <ButtonBar />
            </Card>
          </div>
        </LoadState>
      )}
      {isOwed && due.data?.isAvailable && !due.data.amount && booking.status === "PENDING" && <p className="max-w-2xl text-lg">There is nothing to pay yet. {booking.isPriceOpen ? "Once we have set the price of your menu, you see it and pay here." : booking.isMenuWaiting ? "Once we have approved your menu, you see the final price and pay here." : booking.price.delivery?.charge === null ? "Once we have added the delivery charge, you see the final price and pay here." : `Once we have checked your request, you pay ${hasAdvance(booking.price) ? "the advance" : `the full amount of ${rupees(booking.totalAmount)}`} here.`}</p>}
      {isOwed && due.data?.isAvailable && <PaymentPanel reference={booking.bookingNumber} contact={booking.contact} queryKey={queryKey} />}
      {isOwed && due.data && !due.data.isAvailable && (
        <div className="max-w-2xl space-y-3 rounded-lg bg-sand p-6 text-lg">
          <p>Online payment is not available at the moment. {due.data.instructions ? "You can pay like this:" : "We will contact you about the payment."}</p>
          {due.data.instructions && <p className="whitespace-pre-line">{due.data.instructions}</p>}
        </div>
      )}
    </section>
  );
}
