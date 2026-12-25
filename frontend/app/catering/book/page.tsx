import { Suspense } from "react";
import { ButtonLink } from "@/components/button-link";
import { PageHeader, TextLink } from "@/components/section";
import { getMenu } from "@/features/catering/api";
import { getSettings } from "@/features/settings/api";
import { whatsappLink } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/catering/book", "Book an event", "Book Andhra vegetarian catering for your event in Hyderabad.");

/** Bookings are taken on WhatsApp until the online form replaces this page in Phase 3. */
export default async function BookPage({ searchParams }: PageProps<"/catering/book">) {
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Book an event">
        <p>
          We take bookings on WhatsApp for now. Send us the details below at least {settings.noticeHours} hours ahead, and we will tell you whether your date is free.
        </p>
      </PageHeader>
      <div className="container-page pb-20">
        <ul className="mb-8 list-disc space-y-2 pl-5 text-lg marker:text-terracotta">
          <li>Event date, and lunch or dinner</li>
          <li>
            Number of guests ({settings.minGuests} to {settings.maxGuests})
          </li>
          <li>Delivery address</li>
          <li>Anything we should know: less spice, Jain food, lift access, parking</li>
        </ul>
        {settings.whatsapp ? (
          <Suspense fallback={<p className="min-h-12 text-lg">Preparing your message…</p>}>
            <BookingLinkForMenu number={settings.whatsapp} searchParams={searchParams} />
          </Suspense>
        ) : (
          <TextLink href="/contact">See how to contact us</TextLink>
        )}
      </div>
    </>
  );
}

async function BookingLinkForMenu({ number, searchParams }: { number: string; searchParams: PageProps<"/catering/book">["searchParams"] }) {
  const { menu: slug } = await searchParams;
  const menu = typeof slug === "string" ? await getMenu(slug) : null;
  return <BookingLink number={number} menuName={menu?.name} />;
}

function BookingLink({ number, menuName }: { number: string; menuName?: string }) {
  const message = ["Hi! I would like to book catering.", `Menu: ${menuName ?? ""}`, "Date:", "Lunch or dinner:", "Guests:", "Address:", "Notes:"].join("\n");
  return (
    <>
      {menuName && <p className="mb-4 text-lg">Menu chosen: <strong className="font-semibold">{menuName}</strong></p>}
      <ButtonLink href={whatsappLink(number, message)}>Send details on WhatsApp</ButtonLink>
    </>
  );
}
