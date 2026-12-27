import { ButtonLink } from "@/components/button-link";
import { PageHeader } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { KITCHEN, SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/about", "About our South Indian vegetarian kitchen in Hyderabad", `${SITE_NAME} is a home-style South Indian vegetarian kitchen in Hyderabad that caters events and makes traditional snacks.`);

export default async function AboutPage() {
  const { minGuests, maxGuests, address } = await getSettings();
  return (
    <>
      <PageHeader title="The food you'd cook at home, for everyone you invited" />
      <div className="container-page pb-20">
        <div className="max-w-2xl space-y-5 text-lg">
          <p>Zodokarte, by {KITCHEN}, is a home-style South Indian vegetarian kitchen in Hyderabad. We cater house-warmings, weddings, birthdays and office lunches, for {minGuests} to {maxGuests} guests.</p>
          <p>We cook the morning of your event and deliver the food hot. Our menus run from a simple everyday meal to a full wedding spread with biryani, paneer curry, bajji and a sweet.</p>
          <p>The same kitchen makes South Indian snacks. Some are best eaten fresh nearby; others are packed to travel.</p>
          {address && <p>You will find us at {address}.</p>}
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/catering">Explore Catering</ButtonLink>
          <ButtonLink href="/contact" variant="secondary">Contact us</ButtonLink>
        </div>
      </div>
    </>
  );
}
