import type { Metadata } from "next";
import { MyBookings } from "@/features/booking/my-bookings";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

export default function MyBookingsPage() {
  return <MyBookings />;
}
