import { ButtonLink } from "@/components/button-link";
import { BreadcrumbData, JsonLd } from "@/components/json-ld";
import { PageHeader, Section } from "@/components/section";
import { getMenus, noticeText } from "@/features/catering/api";
import { CategoryRow } from "@/features/catering/category-row";
import { MenuGrid } from "@/features/catering/menu-card";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings } from "@/features/settings/api";
import { menuListData } from "@/lib/business-data";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata(
  "/catering",
  "South Indian vegetarian catering menus in Hyderabad",
  "Compare Zodokarte's South Indian vegetarian catering menus, with the dishes, price per person and minimum guests for each.",
);

export default async function CateringPage() {
  const [menus, settings] = await Promise.all([getMenus(), getSettings()]);
  return (
    <>
      <BreadcrumbData trail={[["Catering", "/catering"]]} />
      {menus.length > 0 && <JsonLd data={menuListData(menus)} />}
      <PageHeader title="Catering menus">
        <p>
          All vegetarian, for {settings.minGuests} to {settings.maxGuests} guests. Please book at least {noticeText(menus, settings)}.
        </p>
      </PageHeader>
      <div className="container-page pb-14">
        <h2 className="mb-8 text-2xl text-green">Shop by categories</h2>
        <CategoryRow current="/catering" />
      </div>
      <div className="container-page pb-16">
        {menus.length > 0 ? <MenuGrid menus={menus} heading="h2" /> : <p className="text-lg">No menus are available right now. Please contact us to plan your event.</p>}
      </div>
      <Section
        title={`More than ${settings.customizationMinGuests - 1} guests?`}
        intro="Larger events can change the dal, curry, sweet or rice, and add starters. We confirm any extra cost per person before you pay."
        tone="sand"
      >
        <ButtonLink href="/catering/book">Plan a large event</ButtonLink>
      </Section>
      <Section title="Not sure which menu fits?" intro="Tell us about your event, and we will help you choose.">
        <ContactButtons reason="CATERING" />
      </Section>
    </>
  );
}
