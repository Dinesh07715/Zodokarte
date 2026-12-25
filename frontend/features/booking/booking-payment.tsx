"use client";

import { ErrorNotice } from "@/components/form";
import { useDue } from "@/features/payments/api";
import { PaymentPanel } from "@/features/payments/payment-panel";
import { rupees } from "@/lib/format";
import type { Booking } from "./api";

function paymentStatus({ status, amountPaid, balanceAmount, price }: Booking): string {
  const paid = Number(amountPaid);
  if (paid === 0) return status === "CANCELLED" ? "Nothing to pay" : "Not paid yet";
  if (status === "CANCELLED") return "Paid before the cancellation";
  if (Number(balanceAmount) <= 0) return "Paid in full";
  return paid >= Number(price.advanceAmount) ? "Advance paid" : "Partly paid";
}

/** All that concerns money, whether or not something is due. Every amount comes from the API. */
export function BookingPayment({ booking, queryKey }: { booking: Booking; queryKey: unknown[] }) {
  const due = useDue(booking.bookingNumber, false);
  const isCancelled = booking.status === "CANCELLED";
  const rows = [
    ["Booking number", booking.bookingNumber],
    ["Payment status", paymentStatus(booking)],
    ["Booking total", rupees(booking.totalAmount)],
    ["Advance", rupees(booking.price.advanceAmount)],
    ["Paid so far", rupees(booking.amountPaid)],
    ...(isCancelled ? [] : [["Remaining balance", rupees(booking.balanceAmount)]]),
    ...(due.data && !isCancelled ? [["To pay now", rupees(due.data.amount ?? 0)]] : []),
  ];
  const isOwed = !isCancelled && Number(booking.balanceAmount) > 0;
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
      {!due.data && <ErrorNotice error={due.error} />}
      {isOwed && due.data?.isAvailable && !due.data.amount && booking.status === "PENDING" && <p className="max-w-2xl text-lg">There is nothing to pay yet. Once we have checked your request, you can pay the advance here.</p>}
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
