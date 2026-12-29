import { PageHeader } from "@/components/section";
import { Track } from "@/features/account/track";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/track", "Track your order or booking", "See how far your Zodokarte snack order or catering booking has come.");

export default function TrackPage() {
  return (
    <>
      <PageHeader title="Track your order">
        <p>Your snack orders and catering bookings, and how far they have come. No order number needed.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <Track />
      </div>
    </>
  );
}
