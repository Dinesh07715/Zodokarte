"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState, type ReactNode } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, Loading } from "@/components/form";
import { PageHeader, TextLink } from "@/components/section";
import { useSession } from "@/features/auth/api";
import { SignOutButton } from "@/features/auth/login-page";
import { request } from "@/lib/browser-api";
import { longDate, rupees } from "@/lib/format";
import { booking, bookingSummary, SLOT_NAMES, STATUS_NAMES, type BookingStatus } from "./api";
import { BookingDetails } from "./booking-details";

/** Sends visitors to sign in and brings them back. The API decides what they may see. */
function CustomerOnly({ path, children }: { path: string; children: ReactNode }) {
  const router = useRouter();
  const session = useSession();
  const isVisitor = session.data?.user === null;
  useEffect(() => {
    if (isVisitor) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isVisitor, path, router]);
  if (session.error) return <div className="container-page py-16"><ErrorNotice error={session.error} /></div>;
  if (!session.data?.user) return <div className="container-page py-16"><Loading /></div>;
  if (session.data.user.role !== "CUSTOMER") {
    return (
      <PageHeader title="My bookings">
        <p>You are signed in as staff. <TextLink href="/admin/bookings">See all bookings</TextLink></p>
      </PageHeader>
    );
  }
  return children;
}

export const MyBookings = () => (
  <CustomerOnly path="/my-bookings">
    <PageHeader title="My bookings" />
    <div className="container-page space-y-8 pb-20">
      <BookingList />
      <SignOutButton to="/" />
    </div>
  </CustomerOnly>
);

function BookingList() {
  const query = useQuery({ queryKey: ["bookings"], queryFn: () => request(z.array(bookingSummary), "GET", "/bookings") });
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorNotice error={query.error} />;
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
            {SLOT_NAMES[b.slot]}, {b.menuName}, {b.guestCount} guests, {rupees(b.totalAmount)}
          </p>
          <p className="text-muted">{b.bookingNumber}</p>
        </li>
      ))}
    </ul>
  );
}

const HEADLINES: Record<BookingStatus, { title: string; text: string }> = {
  PENDING: { title: "We have your request", text: "Your date is held for you. The booking is final once we confirm it, and this page will show it." },
  AWAITING_PAYMENT: { title: "Waiting for your payment", text: "Your booking is confirmed once the advance is received." },
  CONFIRMED: { title: "Your booking is confirmed", text: "We look forward to cooking for you." },
  PREPARING: { title: "Your food is being prepared", text: "The kitchen is at work." },
  OUT_FOR_DELIVERY: { title: "Your food is on its way", text: "Please keep your phone close." },
  DELIVERED: { title: "Delivered", text: "Thank you for choosing us." },
  CANCELLED: { title: "This booking is cancelled", text: "" },
};

export function MyBooking({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  return (
    <CustomerOnly path={`/my-bookings/${number}`}>
      <BookingView number={number} />
    </CustomerOnly>
  );
}

function BookingView({ number }: { number: string }) {
  const queryClient = useQueryClient();
  const [isAsking, setIsAsking] = useState(false);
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

  if (query.isPending) return <div className="container-page py-16"><Loading /></div>;
  if (!query.data) {
    return (
      <div className="container-page space-y-6 py-16">
        <h1 className="text-4xl text-green">Booking {number}</h1>
        <ErrorNotice error={query.error} />
        <TextLink href="/my-bookings">All my bookings</TextLink>
      </div>
    );
  }
  const { title, text } = HEADLINES[query.data.status];
  return (
    <>
      <PageHeader title={title}>
        <p>{query.data.status === "CANCELLED" ? query.data.cancellationReason : text}</p>
        <p className="mt-2">
          Booking number <strong className="font-semibold text-charcoal">{query.data.bookingNumber}</strong>
        </p>
      </PageHeader>
      <div className="container-page space-y-10 pb-20">
        <BookingDetails booking={query.data} />
        <ErrorNotice error={cancel.error} />
        <div className="flex flex-wrap items-center gap-4">
          <TextLink href="/my-bookings">All my bookings</TextLink>
          {query.data.canCancel &&
            (isAsking ? (
              <>
                <p>Cancel this request and give up the date?</p>
                <Button variant="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>
                  Yes, cancel it
                </Button>
                <Button variant="secondary" onClick={() => setIsAsking(false)}>
                  Keep it
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setIsAsking(true)}>
                Cancel request
              </Button>
            ))}
        </div>
      </div>
    </>
  );
}
