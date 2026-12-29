import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
import { getSettings } from "@/features/settings/api";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const { terms } = await getSettings();
  return { ...pageMetadata("/terms", "Terms of service", `The terms for booking catering and ordering snacks from ${SITE_NAME}.`), ...(!terms && { robots: { index: false } }) };
}

export default async function TermsPage() {
  const { terms } = await getSettings();
  return <PolicyPage title="Terms of service" text={terms} />;
}
