import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button-link";
import { JsonLd } from "@/components/json-ld";
import { TextLink } from "@/components/section";
import { byCourse, getMenu, getMenus } from "@/features/catering/api";
import { MenuPicture } from "@/features/catering/menu-card";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { env } from "@/lib/env";
import { rupees } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

/** Without this, a page cannot be made anew after a change: its shared shell has nothing to show before the name in the address is known. */
export const instant = false;

export async function generateStaticParams() {
  return (await getMenus()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/catering/[slug]">): Promise<Metadata> {
  const menu = await getMenu((await params).slug);
  if (!menu) return { title: "Menu not found", robots: { index: false } };
  const description = `${menu.description ?? menu.name} ${rupees(menu.pricePerPerson)} per person, minimum ${menu.minGuests} guests.`;
  return pageMetadata(`/catering/${menu.slug}`, `${menu.name} catering menu`, description, menu.image?.url);
}

export default async function MenuPage({ params }: PageProps<"/catering/[slug]">) {
  const menu = await getMenu((await params).slug);
  if (!menu) notFound();

  const trail = [
    ["Home", "/"],
    ["Catering", "/catering"],
    [menu.name, `/catering/${menu.slug}`],
  ];
  return (
    <article className="container-page py-10 sm:py-14">
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: env.NEXT_PUBLIC_SITE_URL + path })),
        }}
      />
      <TextLink href="/catering">All catering menus</TextLink>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-14">
        <div>
          <h1 className="text-4xl text-green sm:text-5xl">{menu.name}</h1>
          <p className="mt-4 text-2xl font-semibold text-terracotta">{rupees(menu.pricePerPerson)} per person</p>
          <p className="mt-1">
            For {menu.minGuests} to {menu.maxGuests} guests
          </p>
          {menu.description && <p className="mt-5 text-lg">{menu.description}</p>}
          <ButtonLink href={`/catering/book?menu=${menu.slug}`} className="mt-8">
            Book this menu
          </ButtonLink>
        </div>
        <div className="relative aspect-[11/6] self-start overflow-hidden rounded-lg bg-sand">
          <MenuPicture menu={menu} sizes="(min-width: 1024px) 600px, 100vw" preload />
        </div>
      </div>
      <h2 className="mt-14 text-3xl text-green">What is served</h2>
      {menu.dishes.length > 0 ? (
        <dl className="mt-6 grid gap-x-12 sm:grid-cols-2">
          {byCourse(menu.dishes).map((course) => (
            <div key={course.name} className="grid grid-cols-[9rem_1fr] gap-x-4 border-t border-line py-4">
              <dt className="text-muted">{course.name}</dt>
              {course.dishes.map((dish) => (
                <dd key={dish.name} className="col-start-2 text-lg font-medium">
                  {dish.name}
                  {dish.rotatesDaily && <span className="font-normal text-muted"> (changes daily)</span>}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 text-lg">The dish list for this menu is being updated. Please contact us for details.</p>
      )}
      <section className="mt-14 border-t border-line pt-8">
        <h2 className="mb-5 text-3xl text-green">Questions about this menu?</h2>
        <ContactButtons reason="CATERING" />
      </section>
    </article>
  );
}
