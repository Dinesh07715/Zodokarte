"use client";

import { useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, Checkbox } from "@/components/form";
import { LoadState } from "@/components/loading";
import { ButtonBar, Lines } from "@/components/skeletons";
import { useNeedsPhone, useSession } from "@/features/auth/api";
import { CustomerSignIn } from "@/features/auth/customer-sign-in";
import { OtpForm } from "@/features/auth/otp-form";
import { usePaymentStatus } from "@/features/payments/api";
import { longDate, phoneNumber, rupees } from "@/lib/format";
import { SLOT_NAMES, slotText, type Quote } from "./api";
import { WishList } from "./menu-request";
import { OWN_MENU, type MenuRequestBody } from "./menu-wishes";
import { needsList, venueText } from "./booking-details";
import type { BookableMenu } from "./booking-wizard";
import type { CheckedEvent } from "./event-form";
import { PriceSummary } from "./price-summary";

interface ReviewProps {
  event: CheckedEvent;
  menu: BookableMenu;
  price: Quote;
  menuRequest: MenuRequestBody | null;
  canAskForChanges: boolean;
  policy: string | null;
  busy: boolean;
  onEditEvent: () => void;
  onEditMenu: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

/** Everything once more before it is sent. */
export function ReviewStep({ event: { payload, isDeliveryChecked }, menu, price, menuRequest, canAskForChanges, policy, busy, onEditEvent, onEditMenu, onConfirm, children }: ReviewProps) {
  const session = useSession();
  const payment = usePaymentStatus();
  const [isAccepted, setIsAccepted] = useState(false);
  const [isAsked, setIsAsked] = useState(false);
  const { contact, venue, needs, guestCount, deliverySlot } = payload;
  const requests = needsList(needs);
  const user = session.data?.user;
  const needsPhone = useNeedsPhone(user);
  const isDeliveryUnknown = price.delivery?.charge === null;
  const paysNext = payment.data?.isAvailable && !payment.data.reviewBookingsFirst && !menuRequest && menu.slug !== OWN_MENU && !isDeliveryUnknown;
  const isOwn = menu.slug === OWN_MENU;
  const total = rupees(price.totalAmount);
  const rows = [
    ["Event date", longDate(payload.eventDate)],
    ["Meal", SLOT_NAMES[payload.slot]],
    ["Delivery slot", slotText(deliverySlot)],
    ["Guests", String(guestCount)],
    ...(price.isBoxed ? [["Packing", "Food packed in boxes"]] : []),
    ["Deliver to", venueText(venue)],
    ...(venue.latitude !== undefined ? [["Map", "Your pin goes to the driver"]] : []),
    ["Contact", [contact.name, phoneNumber(contact.phone), contact.email].filter(Boolean).join(", ")],
    ...(requests.length > 0 ? [["Requests", requests.join(". ")]] : []),
  ];
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.3fr_1fr]">
      <section aria-labelledby="summary-title" className="space-y-6 rounded-lg border border-line bg-white p-6">
        <h3 id="summary-title" className="text-2xl text-green">Order summary</h3>
        <dl className="grid grid-cols-[6.5rem_1fr] gap-x-6 gap-y-3">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted">{name}</dt>
              <dd className="text-right font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        {!isDeliveryChecked && <p className="text-muted">We check that we can deliver to this address before we confirm.</p>}
        <Button variant="secondary" onClick={onEditEvent}>
          Change event details
        </Button>
        <div className="border-t border-line pt-6">
          <h3 className="text-xl text-green">{menu.name}</h3>
          {menu.description && <p className="mt-1 text-muted">{menu.description}</p>}
          <h4 className="mt-3 font-semibold">{isOwn ? "Dishes you chose" : menuRequest ? "Original package" : "Dishes included"}</h4>
          <ul className="mt-1 mb-5 list-disc pl-5 marker:text-terracotta sm:columns-2">
            {price.dishes.map((dish) => (
              <li key={dish}>{dish}</li>
            ))}
          </ul>
          {menuRequest && (
            <div role="group" aria-label={isOwn ? "Your requirements" : "Your requested changes"} className="mb-5 space-y-2 rounded-lg border border-spice p-4">
              <h4 className="font-semibold">{isOwn ? "Your requirements" : "Your requested changes"}</h4>
              <WishList {...menuRequest} />
              <p className="text-muted">Not approved yet. We check them after you book.{!isOwn && " The price below is for the original package."}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={onEditMenu}>
              Change menu
            </Button>
            {(isOwn || canAskForChanges) && (
              <ButtonLink href={isOwn ? `/catering/${OWN_MENU}` : `/catering/${menu.slug}/customise`} variant="secondary">
                {isOwn ? "Change my dishes" : menuRequest ? "Edit my changes" : "Customise menu"}
              </ButtonLink>
            )}
          </div>
        </div>
        <div className="space-y-4 border-t border-line pt-6">
          <PriceSummary price={price} guestCount={guestCount} isPriceOpen={isOwn} />
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
            <dt>Taxes</dt>
            <dd className="text-right">Included in the price</dd>
            {!price.delivery && (
              <>
                <dt>Delivery</dt>
                <dd className="text-right">Included in the price</dd>
              </>
            )}
          </dl>
          {isDeliveryUnknown && <p className="font-medium text-terracotta">We cannot work out the delivery charge for this address right now. It is not in the total. We contact you about it.</p>}
        </div>
      </section>
      <section aria-labelledby="confirm-title" className="space-y-6 rounded-lg bg-sand p-6 lg:sticky lg:top-24">
        <div>
          <h3 id="confirm-title" className="text-2xl text-green">{paysNext ? "Payment comes next" : "Nothing to pay now"}</h3>
          <p className="mt-2">
            {isOwn
              ? "We check your dishes and set the price first. You then see the final menu and price, and pay only after that."
              : menuRequest
              ? "We check your menu changes first. You then see the final menu and price, and pay only after that."
              : isDeliveryUnknown
              ? "We work out the delivery charge first and add it to your booking. You pay only after that."
              : paysNext
              ? `You pay the full amount of ${total} on the next page. We hold your date for ${payment.data?.holdMinutes} minutes until then.`
              : payment.data?.isAvailable
                ? `Once we have checked your request, you pay the full amount of ${total} on this website.`
                : `We check your request and contact you about paying the full amount of ${total}.`}
          </p>
        </div>
        <p>
          We contact you on <strong className="font-semibold">{contact.phone}</strong>.
        </p>
        <LoadState query={session} label="your account">
          <Lines />
          <ButtonBar className="mt-4 w-44" />
        </LoadState>
        {session.data &&
          (!user ? (
            <>
              <p>Sign in to confirm, so that you can follow your booking.</p>
              <CustomerSignIn next="/catering/book" initialPhone={contact.phone} />
            </>
          ) : user.role !== "CUSTOMER" ? (
            <p>You are signed in as staff. Sign out of the admin area to book as a customer.</p>
          ) : needsPhone ? (
            <>
              <h4 className="font-semibold">Verify your mobile number</h4>
              <p>We ask for this once, so that we can reach you about your bookings.</p>
              <OtpForm connect initialPhone={contact.phone} />
            </>
          ) : policy ? (
            <>
              <div>
                <h4 className="font-semibold">Cancellation policy</h4>
                <p className="mt-1 whitespace-pre-line">{policy}</p>
                <Checkbox label="I accept the cancellation policy" checked={isAccepted} error={isAsked && !isAccepted ? "Please accept the cancellation policy." : undefined} onChange={(e) => setIsAccepted(e.target.checked)} />
              </div>
              <Button
                busy={busy}
                onClick={() => {
                  setIsAsked(true);
                  if (isAccepted) onConfirm();
                }}
              >
                Confirm booking
              </Button>
              <p className="text-muted">Your date is reserved once you confirm. We then check your request.</p>
            </>
          ) : (
            <p>The cancellation policy is being updated. Please reload this page in a minute.</p>
          ))}
        {children}
      </section>
    </div>
  );
}
