import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/form";
import { MyBooking } from "@/features/booking/my-bookings";

export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

export default function MyBookingPage({ params }: PageProps<"/my-bookings/[number]">) {
  return (
    <Suspense fallback={<div className="container-page py-16"><Loading /></div>}>
      <MyBooking params={params} />
    </Suspense>
  );
}
