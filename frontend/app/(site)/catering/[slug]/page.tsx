import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BreadcrumbData, JsonLd } from "@/components/json-ld";
import { TextLink } from "@/components/section";
import { byCourse, getMenu, getMenus } from "@/features/catering/api";
import { BookMenuLink } from "@/features/catering/book-menu-link";
import { DishPhoto } from "@/features/catering/dish-photo";
import { MenuPicture } from "@/features/catering/menu-card";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings } from "@/features/settings/api";
import { menuData } from "@/lib/business-data";
import { rupees } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

/** Without this, a page cannot be made anew after a change: its shared shell has nothing to show before the name in the address is known. */
export const instant = false;

export async function generateStaticParams() {
  const menus = await getMenus();
  // Next.js needs at least one page to build. While no menu is on sale, this one is "not found".
  return menus.length > 0 ? menus.map(({ slug }) => ({ slug })) : [{ slug: "none-yet" }];
}

export async function generateMetadata({ params }: PageProps<"/catering/[slug]">): Promise<Metadata> {
  const menu = await getMenu((await params).slug);
  if (!menu) return { title: "Menu not found", robots: { index: false } };
  const description = `${menu.description ?? menu.name} ${rupees(menu.pricePerPerson)} per person, minimum ${menu.minGuests} guests.`;
  return pageMetadata(`/catering/${menu.slug}`, `${menu.name} catering menu`, description, menu.image);
}

export default async function MenuPage({ params }: PageProps<"/catering/[slug]">) {
  const { slug } = await params;
  const [menu, settings] = await Promise.all([getMenu(slug), getSettings()]);
  if (!menu) notFound();

  return (
    <article className="container-page py-10 sm:py-14">
      <BreadcrumbData trail={[["Catering", "/catering"], [menu.name, `/catering/${menu.slug}`]]} />
      <JsonLd data={menuData(menu, settings)} />
      <TextLink href="/catering">All catering menus</TextLink>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-14">
        <div>
          <h1 className="text-4xl text-green sm:text-5xl">{menu.name}</h1>
          <p className="mt-4 text-2xl font-semibold text-terracotta">{rupees(menu.pricePerPerson)} per person</p>
          <p className="mt-1">
            For {menu.minGuests} to {menu.maxGuests} guests
          </p>
          {menu.description && <p className="mt-5 text-lg">{menu.description}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            <BookMenuLink menu={menu.slug} />
          </div>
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
                <dd key={dish.name} className="col-start-2 flex items-center gap-3 py-0.5 text-lg font-medium">
                  <DishPhoto src={dish.image?.url} />
                  <span>
                    {dish.name}
                    {dish.rotatesDaily && <span className="font-normal text-muted"> (changes daily)</span>}
                  </span>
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
