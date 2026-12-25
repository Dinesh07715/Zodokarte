import { AdminBookingPage } from "@/features/admin/bookings-page";

export const metadata = { title: "Booking" };

export default function Page({ params }: PageProps<"/admin/bookings/[number]">) {
  return <AdminBookingPage params={params} />;
}
