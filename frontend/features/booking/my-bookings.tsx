"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { ErrorNotice } from "@/components/form";
import { hasFailed, LoadingArea, LoadState } from "@/components/loading";
import { PageHeader, TextLink } from "@/components/section";
import { OwnBookingSkeleton, OwnListSkeleton } from "@/components/site-skeletons";
import { AccountNav, CancelButton, CustomerOnly, OtherNumberHint } from "@/features/auth/customer-only";
import { SignOutButton } from "@/features/auth/login-page";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { PaymentState } from "@/features/payments/payment-state";
import { request, RequestError } from "@/lib/browser-api";
import { longDate } from "@/lib/format";
import { booking, bookingSummary, deliveredText, type Booking, SLOT_NAMES, STATUS_NAMES, totalText, type BookingStatus } from "./api";
import { BookingDetails } from "./booking-details";
import { FoodInstructions } from "./food-instructions";
import { MenuRequestDetails } from "./menu-request";
import { BookingPayment } from "./booking-payment";

export const MyBookings = () => (
  <CustomerOnly
    path="/my-bookings"
    loading={<LoadingArea label="your bookings"><OwnListSkeleton /></LoadingArea>}
    frame={(content) => (
      <>
        <PageHeader title="My bookings">
          <AccountNav current="/my-bookings" />
        </PageHeader>
        <div className="container-page space-y-8 pb-20">{content}</div>
      </>
    )}
  >
    <BookingList />
    <SignOutButton to="/" />
  </CustomerOnly>
);

export const useMyBookings = (options: { refetchInterval?: number } = {}) => useQuery({ queryKey: ["bookings"], queryFn: () => request(z.array(bookingSummary), "GET", "/bookings"), ...options });

function BookingList() {
  const query = useMyBookings();
  if (!query.data) {
    return (
      <LoadState query={query} label="your bookings">
        <OwnListSkeleton />
      </LoadState>
    );
  }
  if (query.data.length === 0) {
    return (
      <div>
        <p className="mb-5 text-lg">You have no bookings yet.</p>
        <ButtonLink href="/catering/book">Book an event</ButtonLink>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {query.data.map((b) => (
        <li key={b.bookingNumber} className="rounded-lg border border-line bg-white p-5">
          <p className="font-semibold text-terracotta">{STATUS_NAMES[b.status]}</p>
          <h2 className="mt-1 text-xl text-green">
            <Link href={`/my-bookings/${b.bookingNumber}`} className="hover:underline">
              {longDate(b.eventDate)}
            </Link>
          </h2>
          <p className="mt-2">
            {SLOT_NAMES[b.slot]}{b.deliverySlot && `, ${deliveredText(b.deliverySlot)}`}, {b.menuName}, {b.guestCount} guests, {totalText(b)}
          </p>
          {b.isMenuWaiting && <p className="font-medium">{b.isPriceOpen ? "We are checking your menu and its price" : "We are checking your menu changes"}</p>}
          <PaymentState {...b} isCancelled={b.status === "CANCELLED"} />
          <p className="text-muted">{b.bookingNumber}</p>
        </li>
      ))}
    </ul>
  );
}

const HEADLINES: Record<BookingStatus, { title: string; text: string }> = {
  PENDING: { title: "We have your request", text: "Your date is held for you. The booking is final once we confirm it, and this page will show it." },
  AWAITING_PAYMENT: { title: "Waiting for your payment", text: "Your booking is confirmed once your payment is received." },
  CONFIRMED: { title: "Your booking is confirmed", text: "We look forward to cooking for you." },
  PREPARING: { title: "Your food is being prepared", text: "The kitchen is at work." },
  OUT_FOR_DELIVERY: { title: "Your food is on its way", text: "Please keep your phone close." },
  DELIVERED: { title: "Delivered", text: "Thank you for choosing us." },
  CANCELLED: { title: "This booking is cancelled", text: "" },
};

const MENU_REQUESTS: Record<NonNullable<Booking["menuRequest"]>["state"], { title: string; text: string }> = {
  PENDING: { title: "We are checking your menu changes", text: "You will see the final menu and price here before you pay anything." },
  APPROVED: { title: "Your final menu", text: "Please check the final menu and price before you pay." },
  REJECTED: { title: "We could not make your menu changes", text: "Your booking has the original package, at its original price." },
};

const OWN_MENU_REQUESTS: Partial<typeof MENU_REQUESTS> = {
  PENDING: { title: "We are checking your menu", text: "You will see the final menu and its price here before you pay anything." },
};

/** Also shown while the number in the address is not known yet. */
export const MyBookingLoading = () => (
  <>
    <PageHeader title="Your booking" />
    <div className="container-page pb-20">
      <LoadingArea label="your booking">
        <OwnBookingSkeleton />
      </LoadingArea>
    </div>
  </>
);

export function MyBooking({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  return (
    <CustomerOnly path={`/my-bookings/${number}`} loading={<MyBookingLoading />}>
      <BookingView number={number} />
    </CustomerOnly>
  );
}

function BookingView({ number }: { number: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["booking", number];
  const path = `/bookings/${encodeURIComponent(number)}` as const;
  const query = useQuery({ queryKey, queryFn: () => request(booking, "GET", path), refetchInterval: 60_000 });
  const cancel = useMutation({
    mutationFn: () => request(booking, "POST", `${path}/cancel`),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey }),
  });

  if (query.isPending && !hasFailed(query)) return <MyBookingLoading />;
  if (!query.data) {
    return (
      <div className="container-page space-y-6 py-16">
        <h1 className="text-4xl text-green">Booking {number}</h1>
        <LoadState query={query} label="your booking" />
        {query.error instanceof RequestError && query.error.status === 404 && <OtherNumberHint />}
        <TextLink href="/my-bookings">All my bookings</TextLink>
      </div>
    );
  }
  const { title, text } = HEADLINES[query.data.status];
  const { menuRequest } = query.data;
  const about = menuRequest && ((menuRequest.isOwn && OWN_MENU_REQUESTS[menuRequest.state]) || MENU_REQUESTS[menuRequest.state]);
  return (
    <>
      <PageHeader title={title}>
        <p>{query.data.status === "CANCELLED" ? query.data.cancellationReason : text}</p>
        <p className="mt-2">
          Booking number <strong className="font-semibold text-charcoal">{query.data.bookingNumber}</strong>
        </p>
      </PageHeader>
      <div className="container-page space-y-10 pb-20">
        <FoodInstructions needs={query.data.needs} audience="customer" />
        {about && (
          <MenuRequestDetails booking={query.data} title={about.title}>
            {query.data.canCancel && <p className="text-lg">{about.text}</p>}
          </MenuRequestDetails>
        )}
        <BookingPayment booking={query.data} queryKey={queryKey} />
        <BookingDetails booking={query.data} />
        <section className="border-t border-line pt-6">
          <h2 className="mb-4 text-2xl text-green">Questions about this booking?</h2>
          <ContactButtons reason="EXISTING_ORDER" reference={query.data.bookingNumber} />
        </section>
        <ErrorNotice error={cancel.error} />
        <div className="flex flex-wrap items-center gap-4">
          <TextLink href="/my-bookings">All my bookings</TextLink>
          {query.data.status === "DELIVERED" && <TextLink href="/reviews">Write a review</TextLink>}
          {query.data.canCancel && <CancelButton label="Cancel request" question="Cancel this request and give up the date?" busy={cancel.isPending} onConfirm={() => cancel.mutate()} />}
        </div>
      </div>
    </>
  );
}
