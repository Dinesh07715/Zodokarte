import type { Metadata } from "next";
import { Suspense } from "react";
import { MyBooking, MyBookingLoading } from "@/features/booking/my-bookings";

export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

export default function MyBookingPage({ params }: PageProps<"/my-bookings/[number]">) {
  return (
    <Suspense fallback={<MyBookingLoading />}>
      <MyBooking params={params} />
    </Suspense>
  );
}
