import { DetailBlock as Block, Timeline } from "@/components/details";
import { clockTime, longDate, phoneNumber, rupees } from "@/lib/format";
import { deliveredText, ONION_NAMES, SLOT_NAMES, STATUS_NAMES, type Booking } from "./api";
import { PriceSummary } from "./price-summary";

export const venueText = ({ addressLine, landmark, city, state, pincode }: Booking["venue"]) => `${addressLine}${landmark ? `, near ${landmark}` : ""}, ${city}${state ? `, ${state}` : ""} ${pincode}`;

export const needsList = (needs: Booking["needs"]): string[] =>
  [needs.lessSpice && "Less spice", needs.jainFood && "Brahmin food", needs.onionPreference && ONION_NAMES[needs.onionPreference], ...otherNeeds(needs)].filter((line): line is string => typeof line === "string");
/** Those that `FoodInstructions` does not show. */
const otherNeeds = (needs: Booking["needs"]): string[] =>
  [
    needs.hasLiftAccess !== undefined && (needs.hasLiftAccess ? "Lift available" : "No lift"),
    needs.floorNumber && `Floor: ${needs.floorNumber}`,
    needs.parkingInfo && `Parking: ${needs.parkingInfo}`,
    needs.instructions,
  ].filter((line): line is string => typeof line === "string" && line !== "");

/** Shown to the customer and, with more around it, to staff. */
function taxesAndDelivery({ price: { delivery }, deliverySlot }: Booking) {
  if (delivery?.charge === null) return "Taxes are included in the price. The delivery charge was not known, and is not in the total.";
  if (delivery) return "Taxes are included in the price.";
  // Older bookings, as they were agreed.
  return deliverySlot ? "Taxes and delivery are included in the price." : "Taxes are included in the price. Delivery is arranged after booking.";
}

export function BookingDetails({ booking }: { booking: Booking }) {
  const { contact, venue, needs, schedule, deliverySlot } = booking;
  const requests = otherNeeds(needs);
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Block title="Progress">
        <Timeline entries={booking.timeline} names={STATUS_NAMES} />
      </Block>
      <Block title="Event">
        <p className="text-lg font-medium">{longDate(booking.eventDate)}</p>
        <p>
          {SLOT_NAMES[booking.slot]}{!schedule && !deliverySlot && `, delivered between ${clockTime(booking.startsAt)} and ${clockTime(booking.endsAt)}`}, for {booking.guestCount} guests
        </p>
        {deliverySlot && (
          <p className="mt-1">
            Delivery slot: <strong className="font-semibold">{deliveredText(deliverySlot)}</strong>
          </p>
        )}
        {schedule && (
          <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1">
            {([["Event starts", schedule.eventStart], ["Food arrives", schedule.delivery], ["Setting up", schedule.setup], ["Food is served", schedule.serving]] as const).map(
              ([name, at]) =>
                at && (
                  <div key={name} className="contents">
                    <dt className="text-muted">{name}</dt>
                    <dd>{clockTime(at)}</dd>
                  </div>
                ),
            )}
          </dl>
        )}
        {booking.isBoxed && <p className="mt-1">Food packed in boxes</p>}
        <address className="mt-3 not-italic">{venueText(venue)}</address>
        <p className="mt-3">
          {contact.name}, {phoneNumber(contact.phone)}
          {contact.email && `, ${contact.email}`}
        </p>
        {requests.length > 0 && (
          <ul className="mt-3 list-disc pl-5 marker:text-terracotta">
            {requests.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </Block>
      <Block title={booking.menuRequest?.state === "APPROVED" ? `Final menu: ${booking.menuName}` : booking.menuName}>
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
        <PriceSummary price={booking.price} guestCount={booking.guestCount} isPriceOpen={booking.isPriceOpen} />
        <p className="mt-3 text-muted">{taxesAndDelivery(booking)}</p>
        <p className="mt-3">
          Paid so far: {rupees(booking.amountPaid)}.{!booking.isPriceOpen && ` Left to pay: ${rupees(booking.balanceAmount)}.`}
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
