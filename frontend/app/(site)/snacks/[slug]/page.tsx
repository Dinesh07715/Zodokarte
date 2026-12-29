import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BreadcrumbData, JsonLd } from "@/components/json-ld";
import { TextLink } from "@/components/section";
import { AddToCart } from "@/features/cart/add-to-cart";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings } from "@/features/settings/api";
import { getDeliveryZones, getProduct, getProducts, getSnackCategories } from "@/features/snacks/api";
import { ProductPicture } from "@/features/snacks/product-card";
import { ProductGrid } from "@/features/snacks/product-grid";
import { PACKAGING_NAMES, reach } from "@/features/snacks/schemas";
import { env } from "@/lib/env";
import { rupees } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

/** Without this, a page cannot be made anew after a change: its shared shell has nothing to show before the name in the address is known. */
export const instant = false;

export async function generateStaticParams() {
  const products = await getProducts();
  // Next.js needs at least one page to build. Before anything is on sale, this one is "not found".
  return products.length > 0 ? products.map(({ slug }) => ({ slug })) : [{ slug: "none-yet" }];
}

export async function generateMetadata({ params }: PageProps<"/snacks/[slug]">): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return { title: "Snack not found", robots: { index: false } };
  return pageMetadata(`/snacks/${product.slug}`, `${product.name}, South Indian snack`, `${product.description ?? product.name} From ${rupees(product.fromPrice)}.`, product.image);
}

export default async function ProductPage({ params }: PageProps<"/snacks/[slug]">) {
  const { slug } = await params;
  const [product, zones, settings, all, categories] = await Promise.all([getProduct(slug), getDeliveryZones(), getSettings(), getProducts(), getSnackCategories()]);
  if (!product) notFound();
  const { name, images, variants } = product;
  const category = categories.find((one) => one.name === product.category);
  const facts = [
    ["Delivery", `${reach(product.packaging, zones)}, by road`],
    ["Packing", product.packaging.map((kind) => PACKAGING_NAMES[kind]).join(", ")],
    ["Packs", variants.map((v) => v.label).join(", ")],
    ...(product.ingredients ? [["Ingredients", product.ingredients]] : []),
  ];
  // Those of the same category first.
  const others = all.filter((one) => one.slug !== product.slug);
  const related = [...others.filter((one) => one.category === product.category), ...others.filter((one) => one.category !== product.category)].slice(0, 4);
  return (
    <article className="container-page py-5 sm:py-8">
      <BreadcrumbData trail={[["Snacks", "/snacks"], [name, `/snacks/${product.slug}`]]} />
      <JsonLd
        data={{
          "@type": "Product",
          name,
          description: product.description ?? undefined,
          brand: { "@type": "Brand", name: settings.name },
          ...(images.length > 0 && { image: images.map((i) => i.url) }),
          url: `${env.NEXT_PUBLIC_SITE_URL}/snacks/${product.slug}`,
          offers: variants.map((v) => ({ "@type": "Offer", name: v.label, price: v.price, priceCurrency: "INR", availability: `https://schema.org/${v.inStock ? "InStock" : "OutOfStock"}` })),
        }}
      />
      <nav aria-label="Where you are" className="flex flex-wrap gap-x-3 text-muted">
        <TextLink href="/snacks">All snacks</TextLink>
        {category && (
          <>
            <span aria-hidden className="py-1">/</span>
            <TextLink href={`/snacks?category=${encodeURIComponent(category.slug)}#snacks-list`}>{category.name}</TextLink>
          </>
        )}
      </nav>
      <div className="mt-3 grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-10">
        <ul className="grid grid-cols-3 gap-3 self-start">
          <li className="relative col-span-full aspect-[4/3] overflow-hidden sm:aspect-square rounded-lg bg-sand">
            <ProductPicture product={{ name, image: images[0] ?? null }} sizes="(min-width: 640px) 420px, 100vw" preload />
          </li>
          {images.slice(1).map((image) => (
            <li key={image.url} className="relative aspect-square overflow-hidden rounded-lg bg-sand">
              <Image src={image.url} alt={image.alt} fill sizes="(min-width: 1024px) 180px, 33vw" className="object-cover" />
            </li>
          ))}
        </ul>
        <div>
          <h1 className="text-3xl text-green sm:text-4xl">{name}</h1>
          {product.description && <p className="mt-1">{product.description}</p>}
          <div className="mt-3">
            <AddToCart key={product.slug} product={{ name, variants, packaging: product.packaging }} whatsapp={settings.whatsapp} />
          </div>
          <h2 className="mt-7 border-b border-line pb-2 text-xl text-green">More about it</h2>
          <dl className="divide-y divide-line">
            {facts.map(([term, value]) => (
              <div key={term} className="grid grid-cols-[7rem_1fr] gap-4 py-2">
                <dt className="font-semibold">{term}</dt>
                <dd className="whitespace-pre-line">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {related.length > 0 && (
        <section className="mt-9">
          <h2 className="mb-4 text-2xl text-green">More snacks</h2>
          <ProductGrid products={related} />
        </section>
      )}
      <section className="mt-9 border-t border-line pt-8">
        <h2 className="mb-5 text-2xl text-green">Questions about this snack?</h2>
        <ContactButtons reason="SNACKS" />
      </section>
    </article>
  );
}
