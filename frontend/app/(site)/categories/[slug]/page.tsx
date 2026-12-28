import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BreadcrumbData } from "@/components/json-ld";
import { PageHeader, Section } from "@/components/section";
import { ButtonLink } from "@/components/button-link";
import { getCategories } from "@/features/catering/categories";
import { CategoryRow } from "@/features/catering/category-row";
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
  return (await getCategories()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const category = await find(params);
  if (!category) return { title: "Category not found", robots: { index: false } };
  return pageMetadata(`/categories/${category.slug}`, `${category.name}: vegetarian catering menus`, `${count(category.menus.length)} for ${category.name} from our vegetarian kitchen in Hyderabad, with the price per person.`);
}

export default async function CategoryPage({ params }: PageProps<"/categories/[slug]">) {
  const category = await find(params);
  if (!category) notFound();
  const { slug, name, dishes, menus } = category;
  return (
    <>
      <BreadcrumbData trail={[["Catering", "/catering"], [name, `/categories/${slug}`]]} />
      <PageHeader title={name}>
        {dishes.length > 0 && <p>We cook: {dishes.map((dish) => dish.name).join(", ")}.</p>}
      </PageHeader>
      <div className="container-page pb-16">
        <h2 className="mb-6 text-2xl text-green">{dishes.length > 0 ? `${count(menus.length)} with ${name.toLowerCase()}` : count(menus.length)}</h2>
        <MenuGrid menus={menus} />
      </div>
      <Section title="Want other dishes?" intro="Choose every dish yourself. We check your list and tell you the price before you pay.">
        <ButtonLink href="/catering/make-your-own">Make your own menu</ButtonLink>
      </Section>
      <Section title="Other categories" tone="sand">
        <CategoryRow current={`/categories/${slug}`} />
      </Section>
    </>
  );
}
