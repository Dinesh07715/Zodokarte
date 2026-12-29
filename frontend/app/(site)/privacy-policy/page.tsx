import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";
import { getSettings } from "@/features/settings/api";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const { privacyPolicy } = await getSettings();
  return { ...pageMetadata("/privacy-policy", "Privacy policy", `How ${SITE_NAME} handles your personal information.`), ...(!privacyPolicy && { robots: { index: false } }) };
}

export default async function PrivacyPage() {
  const { privacyPolicy } = await getSettings();
  return <PolicyPage title="Privacy policy" text={privacyPolicy} />;
}
