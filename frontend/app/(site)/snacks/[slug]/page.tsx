import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BreadcrumbData, JsonLd } from "@/components/json-ld";
import { TextLink } from "@/components/section";
import { AddToCart } from "@/features/cart/add-to-cart";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings } from "@/features/settings/api";
import { getDeliveryZones, getProduct, getProducts } from "@/features/snacks/api";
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
  const [product, zones, settings] = await Promise.all([getProduct(slug), getDeliveryZones(), getSettings()]);
  if (!product) notFound();
  const { name, images, variants } = product;
  return (
    <article className="container-page py-10 sm:py-14">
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
      <TextLink href="/snacks">All snacks</TextLink>
      <div className={`mt-6 grid gap-10 lg:gap-14 ${images.length > 0 ? "lg:grid-cols-2" : "max-w-2xl"}`}>
        <div>
          {product.category && <p className="text-muted">{product.category}</p>}
          <h1 className="text-4xl text-green sm:text-5xl">{name}</h1>
          {product.description && <p className="mt-4 text-lg">{product.description}</p>}
          <dl className="my-6 grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">Delivery</dt>
            <dd>{reach(product.packaging, zones)}, by road</dd>
            <dt className="text-muted">Packing</dt>
            <dd>{product.packaging.map((kind) => PACKAGING_NAMES[kind]).join(", ")}</dd>
            {product.ingredients && (
              <>
                <dt className="text-muted">Ingredients</dt>
                <dd className="whitespace-pre-line">{product.ingredients}</dd>
              </>
            )}
          </dl>
          <AddToCart key={product.slug} product={{ name, variants, packaging: product.packaging }} whatsapp={settings.whatsapp} />
        </div>
        {images.length > 0 && (
          <ul className="grid gap-4 self-start">
            {images.map((image, i) => (
              <li key={image.url} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-sand">
                <Image src={image.url} alt={image.alt} fill sizes="(min-width: 1024px) 550px, 100vw" preload={i === 0} className="object-cover" />
              </li>
            ))}
          </ul>
        )}
      </div>
      <section className="mt-14 border-t border-line pt-8">
        <h2 className="mb-5 text-2xl text-green">Questions about this snack?</h2>
        <ContactButtons reason="SNACKS" />
      </section>
    </article>
  );
}
