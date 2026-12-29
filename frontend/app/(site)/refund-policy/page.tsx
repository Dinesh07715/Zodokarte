import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
import { getSettings } from "@/features/settings/api";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

/** Catering and snacks have their own terms. Whichever is not written yet is left out. */
async function getText(): Promise<string | null> {
  const { cancellationPolicy, snackPolicy } = await getSettings();
  return [cancellationPolicy && `Catering bookings\n${cancellationPolicy}`, snackPolicy && `Snack orders\n${snackPolicy}`].filter(Boolean).join("\n\n") || null;
}

export async function generateMetadata(): Promise<Metadata> {
  const text = await getText();
  return { ...pageMetadata("/refund-policy", "Cancellation and refund policy", `How cancellations and refunds work at ${SITE_NAME}.`), ...(!text && { robots: { index: false } }) };
}

export default async function RefundPage() {
  return <PolicyPage title="Cancellation and refund policy" text={await getText()} />;
}
