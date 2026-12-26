import { PageHeader } from "@/components/section";
import { TrackForm } from "@/features/account/track-form";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/track", "Track your order or booking", "See how far your Zodokarte snack order or catering booking has come.");

export default function TrackPage() {
  return (
    <>
      <PageHeader title="Track your order">
        <p>For snack orders and catering bookings. We confirm your mobile number, so that only you can see the details.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <TrackForm />
      </div>
    </>
  );
}
