"use client";

import { Printer } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "@/components/form";
import { ONION_NAMES, SLOT_NAMES, deliveredText, STATUS_NAMES, type Booking } from "@/features/booking/api";
import { ORDER_STATUS_NAMES, type Order } from "@/features/orders/api";
import { PACKAGING_NAMES } from "@/features/snacks/schemas";
import { clockTime, dateTime, longDate } from "@/lib/format";

/** Prints a slip in place of the page around it: see the end of globals.css. Prices and phone numbers are not on it. */
function PrintForKitchen({ children }: { children: ReactNode }) {
  const [isPrinting, setIsPrinting] = useState(false);
  useEffect(() => {
    const done = () => setIsPrinting(false);
    window.addEventListener("afterprint", done);
    return () => window.removeEventListener("afterprint", done);
  }, []);
  return (
    <>
      <Button
        variant="secondary"
        className="mb-8 gap-2"
        onClick={() => {
          flushSync(() => setIsPrinting(true));
          window.print();
        }}
      >
        <Printer aria-hidden size={20} /> Print for the kitchen
      </Button>
      {isPrinting && createPortal(<div className="kitchen-slip hidden bg-white text-lg text-black print:block">{children}</div>, document.body)}
    </>
  );
}

const Head = ({ kind, number, children }: { kind: string; number: string; children?: ReactNode }) => (
  <header className="mb-5 border-b-2 border-black pb-3">
    <p className="font-semibold">Kitchen: {kind}</p>
    <h1 className="text-4xl">{number}</h1>
    {children}
  </header>
);
const Warning = ({ children }: { children: ReactNode }) => <p className="mt-2 w-fit border-2 border-black px-3 py-1 text-xl font-semibold">{children}</p>;

export function BookingSlip({ booking }: { booking: Booking }) {
  const { needs, menuRequest } = booking;
  const isAgreed = ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(booking.status);
  const cooking = [needs.lessSpice && "LESS SPICE", needs.jainFood && "BRAHMIN FOOD", needs.onionPreference && ONION_NAMES[needs.onionPreference].toUpperCase()].filter(Boolean);
  return (
    <PrintForKitchen>
      <Head kind="catering" number={booking.bookingNumber}>
        {!isAgreed && <Warning>{STATUS_NAMES[booking.status].toUpperCase()}: NOT CONFIRMED</Warning>}
        {booking.isMenuWaiting && <Warning>The menu is not approved yet</Warning>}
      </Head>
      <p className="text-3xl font-semibold">{booking.guestCount} guests</p>
      <p className="mt-1 text-2xl">
        {longDate(booking.eventDate)}, {SLOT_NAMES[booking.slot].toLowerCase()}
      </p>
      <p className="text-2xl">Delivery: {booking.deliverySlot ? deliveredText(booking.deliverySlot) : `${clockTime(booking.startsAt)} to ${clockTime(booking.endsAt)}`}</p>
      <p className="mt-1">
        For {booking.contact.name}, {booking.venue.city} {booking.venue.pincode}
      </p>
      {cooking.length > 0 && <Warning>{cooking.join(" · ")}</Warning>}
      {booking.isBoxed && <Warning>PACK IN BOXES</Warning>}
      <h2 className="mt-6 mb-2 text-2xl">{booking.menuName}</h2>
      <table className="w-full border-collapse">
        <tbody>
          {booking.courses.map((course) => (
            <tr key={course.name} className="break-inside-avoid border-t border-black align-top">
              <th scope="row" className="w-1/3 py-2 pr-4 text-left font-medium">
                {course.name}
              </th>
              <td className="py-2">
                <ul>
                  {course.dishes.map((dish) => (
                    <li key={dish} className="text-xl font-semibold">
                      ☐ {dish}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Notes notes={[menuRequest?.agreed?.requirements, needs.instructions]} />
    </PrintForKitchen>
  );
}

export function OrderSlip({ order }: { order: Order }) {
  return (
    <PrintForKitchen>
      <Head kind="snacks" number={order.orderNumber}>
        {["PLACED", "PAYMENT_CONFIRMED", "CANCELLED"].includes(order.status) && <Warning>{ORDER_STATUS_NAMES[order.status].toUpperCase()}: NOT ACCEPTED</Warning>}
      </Head>
      <p>Ordered {dateTime(order.placedAt)}</p>
      <p>
        For {order.contact.name}, {order.address.city} {order.address.pincode}
      </p>
      <ul className="mt-5">
        {order.items.map((item, i) => (
          <li key={i} className="break-inside-avoid border-t border-black py-2 text-xl font-semibold">
            ☐ {item.quantity} × {item.name}, {item.pack}
            <span className="block text-lg font-normal">{PACKAGING_NAMES[item.packaging]}</span>
          </li>
        ))}
      </ul>
      <Notes notes={[order.instructions]} />
    </PrintForKitchen>
  );
}

function Notes({ notes }: { notes: (string | null | undefined)[] }) {
  const written = notes.filter(Boolean);
  if (written.length === 0) return null;
  return (
    <section className="mt-6 break-inside-avoid border-2 border-black p-3">
      <h2 className="text-xl">Instructions</h2>
      {written.map((note, i) => (
        <p key={i} className="whitespace-pre-line">
          {note}
        </p>
      ))}
    </section>
  );
}
