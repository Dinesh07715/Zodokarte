import { DetailBlock as Block, Timeline } from "@/components/details";
import { clockTime, longDate, phoneNumber, rupees } from "@/lib/format";
import { SLOT_NAMES, STATUS_NAMES, type Booking } from "./api";
import { PriceSummary } from "./price-summary";

/** Shown to the customer and, with more around it, to staff. */
export function BookingDetails({ booking }: { booking: Booking }) {
  const { contact, venue, needs } = booking;
  const requests = [
    needs.lessSpice && "Less spice",
    needs.jainFood && "Jain food",
    needs.hasLiftAccess !== undefined && (needs.hasLiftAccess ? "Lift available" : "No lift"),
    needs.floorNumber && `Floor: ${needs.floorNumber}`,
    needs.parkingInfo && `Parking: ${needs.parkingInfo}`,
    needs.instructions,
  ].filter((line) => typeof line === "string" && line !== "");
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Block title="Progress">
        <Timeline entries={booking.timeline} names={STATUS_NAMES} />
      </Block>
      <Block title="Event">
        <p className="text-lg font-medium">{longDate(booking.eventDate)}</p>
        <p>
          {SLOT_NAMES[booking.slot]}, delivered between {clockTime(booking.startsAt)} and {clockTime(booking.endsAt)}, for {booking.guestCount} guests
        </p>
        <address className="mt-3 not-italic">
          {venue.addressLine}
          {venue.landmark && `, near ${venue.landmark}`}, {venue.city}{venue.state && `, ${venue.state}`} {venue.pincode}
        </address>
        <p className="mt-3">
          {contact.name}, {phoneNumber(contact.phone)}
          {contact.email && `, ${contact.email}`}
        </p>
        {requests.length > 0 && (
          <ul className="mt-3 list-disc pl-5 marker:text-terracotta">
            {requests.map((line) => (
              <li key={line as string}>{line}</li>
            ))}
          </ul>
        )}
      </Block>
      <Block title={booking.menuName}>
        <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2">
          {booking.courses.map((course) => (
            <div key={course.name} className="contents">
              <dt className="text-muted">{course.name}</dt>
              <dd>{course.dishes.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </Block>
      <Block title="Price">
        <PriceSummary price={booking.price} guestCount={booking.guestCount} />
        <p className="mt-3">
          Paid so far: {rupees(booking.amountPaid)}. Left to pay: {rupees(booking.balanceAmount)}.
        </p>
      </Block>
      <div className="lg:col-span-2">
        <Block title="Cancellation policy">
          <p className="whitespace-pre-line">{booking.cancellationPolicy}</p>
        </Block>
      </div>
    </div>
  );
}
