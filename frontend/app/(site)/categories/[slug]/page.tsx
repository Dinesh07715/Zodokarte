import { ButtonLink } from "@/components/button-link";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BreadcrumbData } from "@/components/json-ld";
import { PageHeader, Section } from "@/components/section";
import { getCategories } from "@/features/catering/categories";
import { CategoryCards } from "@/features/catering/category-cards";
import { eventPhoto } from "@/features/catering/events";
import { getSettings } from "@/features/settings/api";
import { DishPhotos } from "@/features/catering/dish-photo";
import { MenuGrid } from "@/features/catering/menu-card";
import { pageMetadata } from "@/lib/metadata";

/** As for the page of a menu. */
export const instant = false;

const find = async (params: Promise<{ slug: string }>) => {
  const slug = decodeURIComponent((await params).slug);
  return (await getCategories()).find((category) => category.slug === slug);
};
const count = (n: number) => `${n} ${n === 1 ? "menu" : "menus"}`;

export async function generateStaticParams() {
  const categories = await getCategories();
  // As for menus: at least one page is needed to build.
  return categories.length > 0 ? categories.map(({ slug }) => ({ slug })) : [{ slug: "none-yet" }];
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const category = await find(params);
  if (!category) return { title: "Category not found", robots: { index: false } };
  return pageMetadata(`/categories/${category.slug}`, `${category.name}: vegetarian catering menus`, category.menus.length > 0 ? `${count(category.menus.length)} for ${category.name} from our vegetarian kitchen in Hyderabad, with the price per person.` : `Vegetarian catering for ${category.name} from our kitchen in Hyderabad.`);
}

export default async function CategoryPage({ params }: PageProps<"/categories/[slug]">) {
  const category = await find(params);
  if (!category) notFound();
  const { slug, name, dishes, menus, event } = category;
  const photo = event && eventPhoto(event, (await getSettings()).categoryPhotos);
  return (
    <>
      <BreadcrumbData trail={[["Catering", "/catering"], [name, `/categories/${slug}`]]} />
      <PageHeader title={name}>
        {event?.text && <p>{event.text}</p>}
        {!!event?.minGuests && <p>For {event.minGuests} guests or more.</p>}
        {dishes.length > 0 && <p>We cook: {dishes.map((dish) => dish.name).join(", ")}.</p>}
      </PageHeader>
      <div className="container-page pb-16">
        {photo && (
          <div className="relative mb-10 aspect-[2/1] overflow-hidden rounded-lg bg-sand sm:aspect-[7/2]">
            <Image src={photo.src} alt={photo.alt} fill preload sizes="(min-width: 1152px) 1088px, 100vw" className="object-cover" />
          </div>
        )}
        <DishPhotos dishes={dishes} />
        {menus.length > 0 ? (
          <>
            <h2 className="mb-6 text-2xl text-green">{dishes.length > 0 ? `${count(menus.length)} with ${name.toLowerCase()}` : count(menus.length)}</h2>
            <MenuGrid menus={menus} event={event?.slug} />
          </>
        ) : (
          <>
            <p className="mb-5 text-lg">Choose every dish yourself. We check your list and tell you the price before you pay.</p>
            <ButtonLink href="/catering/make-your-own">Make your own menu</ButtonLink>
          </>
        )}
      </div>
      <Section title="Other categories" tone="sand">
        <CategoryCards except={slug} />
      </Section>
    </>
  );
}
