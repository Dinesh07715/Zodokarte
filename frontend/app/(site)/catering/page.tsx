import { ButtonLink } from "@/components/button-link";
import { BreadcrumbData, JsonLd } from "@/components/json-ld";
import { PageHeader, Section } from "@/components/section";
import { getDeliverySlots, getMenus } from "@/features/catering/api";
import { mealTimes, SLOT_NAMES, SLOTS } from "@/features/booking/api";
import { isTiffinOnly } from "@/features/catering/meals";
import { MenuGrid } from "@/features/catering/menu-card";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { Reviews } from "@/features/home/reviews";
import { getSettings } from "@/features/settings/api";
import { menuListData } from "@/lib/business-data";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata(
  "/catering",
  "South Indian vegetarian catering menus in Hyderabad",
  `Compare the ${SITE_NAME} South Indian vegetarian catering menus, with the dishes, price per person and minimum guests for each.`,
);

export default async function CateringPage() {
  const [menus, settings, deliverySlots] = await Promise.all([getMenus(), getSettings(), getDeliverySlots()]);
  const meals = SLOTS.filter((meal) => deliverySlots[meal].length > 0 && (menus.length === 0 || menus.some((menu) => menu.meals.includes(meal))));
  const tiffin = menus.filter((menu) => isTiffinOnly(menu.meals));
  const others = menus.filter((menu) => !tiffin.includes(menu));
  return (
    <>
      <BreadcrumbData trail={[["Catering", "/catering"]]} />
      {menus.length > 0 && <JsonLd data={menuListData(menus)} />}
      <PageHeader title="Catering menus">
        <p>
          All vegetarian, for {settings.minGuests} to {settings.maxGuests} guests. Please book at least {settings.noticeHours} hours ahead.
        </p>
      </PageHeader>
      <div className="container-page pb-16">
        {meals.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-3 text-2xl text-green">Delivery times</h2>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-3 lg:grid-cols-4">
              {meals.map((meal) => (
                <div key={meal} className="border-t border-line pt-2">
                  <dt className="text-muted">{SLOT_NAMES[meal]}</dt>
                  <dd className="font-semibold">{mealTimes(deliverySlots[meal])}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {tiffin.length > 0 && (
          <section className="mb-12">
            <h2 className="mb-5 text-2xl text-green">{tiffin.every((menu) => menu.meals.includes("BREAKFAST")) ? "Breakfast menus" : "Breakfast and evening tiffin menus"}</h2>
            <MenuGrid menus={tiffin} />
          </section>
        )}
        {tiffin.length > 0 && others.length > 0 && <h2 className="mb-5 text-2xl text-green">Lunch and dinner menus</h2>}
        {menus.length > 0 ? <MenuGrid menus={others} heading={tiffin.length > 0 ? "h3" : "h2"} /> : <p className="text-lg">No menus are available right now. Please contact us to plan your event.</p>}
      </div>
      <Section
        title="Want other dishes?"
        intro="Choose every dish yourself. We check your list and tell you the price before you pay."
        tone="sand"
      >
        <ButtonLink href="/catering/make-your-own">Make your own menu</ButtonLink>
      </Section>
      <Reviews />
      <Section title="Not sure which menu fits?" intro="Tell us about your event, and we will help you choose.">
        <ContactButtons reason="CATERING" />
      </Section>
    </>
  );
}
