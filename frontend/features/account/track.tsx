"use client";

import { PackageSearch } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/button-link";
import { LoadingArea, LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { OwnListSkeleton } from "@/components/site-skeletons";
import { useSession } from "@/features/auth/api";
import { CustomerSignIn } from "@/features/auth/customer-sign-in";
import { SLOT_NAMES, STATUS_NAMES, type BookingStatus } from "@/features/booking/api";
import { useMyBookings } from "@/features/booking/my-bookings";
import { ORDER_STATUS_NAMES, type OrderStatus } from "@/features/orders/api";
import { useMyOrders } from "@/features/orders/my-orders";
import { dateTime, longDate } from "@/lib/format";
import { detailsPath } from "@/lib/navigation";

const BOOKING_STEPS: BookingStatus[] = ["PENDING", "AWAITING_PAYMENT", "CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const ORDER_STEPS: OrderStatus[] = ["PLACED", "PAYMENT_CONFIRMED", "ACCEPTED", "PREPARING", "READY_FOR_DISPATCH", "OUT_FOR_DELIVERY", "DELIVERED"];

interface Tracked {
  number: string;
  title: string;
  about: string;
  status: string;
  /** How far it has come, from 0 to 1. null: cancelled. */
  progress: number | null;
}
const progressOf = <S extends string>(steps: S[], status: S) => (steps.includes(status) ? (steps.indexOf(status) + 1) / steps.length : null);
const isUnderWay = ({ progress }: Tracked) => progress !== null && progress < 1;

/** Everything the customer has ordered, without asking for a number. Signing in shows whose it is. */
export function Track() {
  const session = useSession();
  if (!session.data) {
    return (
      <LoadState query={session} label="your orders">
        <OwnListSkeleton />
      </LoadState>
    );
  }
  const { user } = session.data;
  if (!user) {
    return (
      <div className="space-y-5">
        <p className="text-lg">Sign in with the mobile number or Google account you ordered with. All your orders and bookings then appear here.</p>
        <CustomerSignIn onlySignIn next="/track" />
      </div>
    );
  }
  if (user.role !== "CUSTOMER") {
    return (
      <p className="text-lg">
        You are signed in as staff. <TextLink href="/admin/bookings">Go to the staff pages</TextLink>
      </p>
    );
  }
  return <TrackedList />;
}

function TrackedList() {
  const orders = useMyOrders({ refetchInterval: 60_000 });
  const bookings = useMyBookings({ refetchInterval: 60_000 });
  if (!orders.data || !bookings.data) {
    return orders.error || bookings.error ? (
      <LoadState query={orders.data ? bookings : orders} label="your orders" />
    ) : (
      <LoadingArea label="your orders">
        <OwnListSkeleton />
      </LoadingArea>
    );
  }
  const all: Tracked[] = [
    ...bookings.data.map((b) => ({ number: b.bookingNumber, title: longDate(b.eventDate), about: `Catering, ${SLOT_NAMES[b.slot].toLowerCase()}, ${b.menuName}, ${b.guestCount} guests`, status: STATUS_NAMES[b.status], progress: progressOf(BOOKING_STEPS, b.status) })),
    ...orders.data.map((o) => ({ number: o.orderNumber, title: `Snacks, ${o.itemCount} ${o.itemCount === 1 ? "pack" : "packs"}`, about: `Ordered ${dateTime(o.placedAt)}`, status: ORDER_STATUS_NAMES[o.status], progress: progressOf(ORDER_STEPS, o.status) })),
  ];
  if (all.length === 0) {
    return (
      <div className="space-y-5">
        <PackageSearch aria-hidden size={40} className="text-terracotta" />
        <p className="text-lg">You have no orders or bookings yet. If you ordered with another mobile number or Google account, sign out and sign in with that one.</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/catering">Explore Catering</ButtonLink>
          <ButtonLink href="/snacks" variant="secondary">
            Order Snacks
          </ButtonLink>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-12">
      <Group title="On the way" list={all.filter(isUnderWay)} empty="Nothing is on the way at the moment." />
      <Group title="Earlier" list={all.filter((one) => !isUnderWay(one))} />
    </div>
  );
}

function Group({ title, list, empty }: { title: string; list: Tracked[]; empty?: string }) {
  if (list.length === 0 && !empty) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-5 text-2xl text-green">{title}</h2>
      {list.length === 0 && <p className="text-lg">{empty}</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map(({ number, title, about, status, progress }) => (
          <li key={number} className="relative rounded-lg border border-line bg-white p-5 hover:border-green">
            <p className="text-lg font-semibold text-terracotta">{status}</p>
            {progress !== null && progress < 1 && (
              <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-green" style={{ width: `${progress * 100}%` }} />
              </div>
            )}
            <h3 className="mt-3 text-xl text-green">
              {/* The whole card can be tapped. */}
              <Link href={detailsPath(number)} className="after:absolute after:inset-0 hover:underline">
                {title}
              </Link>
            </h3>
            <p>{about}</p>
            <p className="mt-1 text-muted">Number {number}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
