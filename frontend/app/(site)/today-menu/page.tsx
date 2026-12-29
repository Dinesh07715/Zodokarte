import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button-link";
import { PageHeader } from "@/components/section";
import { TodaysMenu } from "@/features/catering/todays-menu";
import { getSettings } from "@/features/settings/api";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/today-menu", "Today's kitchen menu", "What Zodokarte's South Indian vegetarian kitchen in Hyderabad is cooking today. The dal, curry and sambar change every day.");

export default async function TodayMenuPage() {
  if (!(await getSettings()).showTodaysMenu) notFound();
  return (
    <>
      <PageHeader title="Today's kitchen menu">
        <p>The dal, curry and sambar change every day.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <TodaysMenu />
        <ButtonLink href="/catering" className="mt-8">Explore Catering</ButtonLink>
      </div>
    </>
  );
}
