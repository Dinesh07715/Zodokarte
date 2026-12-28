import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextLink } from "@/components/section";
import { CustomiseMenu } from "@/features/booking/customise-menu";
import { byCourse, getMenu, getMenus } from "@/features/catering/api";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { pageMetadata, UNLISTED } from "@/lib/metadata";

/** As for the menu's own page. */
export const instant = false;

export async function generateStaticParams() {
  return (await getMenus()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/catering/[slug]/customise">): Promise<Metadata> {
  const menu = await getMenu((await params).slug);
  if (!menu) return { title: "Menu not found", robots: { index: false } };
  return { ...pageMetadata(`/catering/${menu.slug}/customise`, `Customise the ${menu.name}`, `Ask for changes to the ${menu.name}.`), robots: UNLISTED };
}

export default async function CustomisePage({ params }: PageProps<"/catering/[slug]/customise">) {
  const menu = await getMenu((await params).slug);
  if (!menu) notFound();
  return (
    <div className="container-page py-10 sm:py-14">
      <TextLink href={`/catering/${menu.slug}`}>{menu.name}</TextLink>
      <h1 className="mt-6 text-4xl text-green sm:text-5xl">Customise your menu</h1>
      <p className="mt-3 mb-10 text-lg">
        {menu.name}, for {menu.minGuests} to {menu.maxGuests} guests. Want quite different dishes? <TextLink href="/catering/make-your-own">Make your own menu</TextLink>
      </p>
      <CustomiseMenu menu={{ slug: menu.slug, name: menu.name, pricePerPerson: menu.pricePerPerson, courses: byCourse(menu.dishes).map(({ name, dishes }) => ({ name, dishes: dishes.map((dish) => dish.name) })) }} />
      <section className="mt-14 border-t border-line pt-8">
        <h2 className="mb-5 text-2xl text-green">Questions about this menu?</h2>
        <ContactButtons reason="CATERING" />
      </section>
    </div>
  );
}
