import { Suspense } from "react";
import { LoadingArea } from "@/components/loading";
import { PageHeader } from "@/components/section";
import { BookingFormSkeleton } from "@/components/site-skeletons";
import { BookingEntry } from "@/features/booking/booking-entry";
import { byCourse, getMenus, noticeText } from "@/features/catering/api";
import { allEvents } from "@/features/catering/events";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings } from "@/features/settings/api";
import { pageMetadata, UNLISTED } from "@/lib/metadata";

/** A form, with one address for each menu. Searches should lead to the menus themselves. */
export const metadata = { ...pageMetadata("/catering/book", "Book an event", "Book South Indian vegetarian catering for your event in Hyderabad."), robots: UNLISTED };

export default async function BookPage() {
  const [settings, menus] = await Promise.all([getSettings(), getMenus()]);
  return (
    <>
      <PageHeader title="Book an event">
        <p>Please book at least {noticeText(menus, settings)}. Your booking is final once we confirm it.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <Suspense fallback={<LoadingArea label="the booking form"><BookingFormSkeleton /></LoadingArea>}>
          <BookingEntry
            menus={menus.map(({ slug, name, description, image, pricePerPerson, minGuests, maxGuests, meals, dishes }) => ({
              slug,
              name,
              description,
              image,
              pricePerPerson,
              minGuests: Math.max(minGuests, settings.minGuests),
              maxGuests,
              meals,
              courses: byCourse(dishes).map((course) => ({ name: course.name, dishes: course.dishes.map((d) => (d.rotatesDaily ? `${d.name} (changes daily)` : d.name)) })),
            }))}
            events={allEvents(settings.events).filter(({ isActive }) => isActive !== false).map(({ slug, name, minGuests }) => ({ slug, name, minGuests: minGuests ?? 0 }))}
            rules={{ minGuests: settings.minGuests, maxGuests: settings.maxGuests, breakfastNoticeHours: settings.breakfastNoticeHours, policy: settings.cancellationPolicy }}
            whatsapp={settings.whatsapp}
          />
        </Suspense>
        <section className="mt-14 border-t border-line pt-8">
          <h2 className="mb-5 text-2xl text-green">Need help with your booking?</h2>
          <ContactButtons reason="CATERING" />
        </section>
      </div>
    </>
  );
}
