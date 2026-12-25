import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
import { getSettings } from "@/features/settings/api";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const { cancellationPolicy } = await getSettings();
  return { ...pageMetadata("/refund-policy", "Cancellation and refund policy", "How cancellations and refunds work at Zodokarte."), ...(!cancellationPolicy && { robots: { index: false } }) };
}

export default async function RefundPage() {
  const { cancellationPolicy } = await getSettings();
  return <PolicyPage title="Cancellation and refund policy" text={cancellationPolicy} />;
}
