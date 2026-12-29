import { Suspense } from "react";
import { ButtonLink } from "@/components/button-link";
import { BreadcrumbData } from "@/components/json-ld";
import { Section } from "@/components/section";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { Reviews } from "@/features/home/reviews";
import { getSettings } from "@/features/settings/api";
import { getDeliveryZones, getProducts, getSnackCategories } from "@/features/snacks/api";
import { Catalogue } from "@/features/snacks/catalogue";
import { SnackCategories } from "@/features/snacks/category-cards";
import { DeliveryBands } from "@/features/snacks/delivery-bands";
import { ProductGrid } from "@/features/snacks/product-grid";
import { SnackSearch } from "@/features/snacks/snack-search";
import { whatsappLink } from "@/lib/format";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/snacks", "South Indian snacks from our kitchen in Hyderabad", `Traditional South Indian snacks from ${SITE_NAME} in Hyderabad, and how far each kind can travel.`);

export default async function SnacksPage() {
  const [products, categories, zones, settings] = await Promise.all([getProducts(), getSnackCategories(), getDeliveryZones(), getSettings()]);
  return (
    <>
      <BreadcrumbData trail={[["Snacks", "/snacks"]]} />
      <header className="container-page py-5 text-center sm:py-6">
        <h1 className="text-3xl text-green sm:text-4xl">South Indian snacks</h1>
        <p className="mt-1 text-muted">{products.length > 0 ? "What we can send depends on the distance by road from our kitchen." : "Our online snacks list is on its way. Until then, ask us what is ready."}</p>
        {products.length > 0 && (
          <Suspense fallback={<div className="mt-4 h-13" />}>
            <SnackSearch />
          </Suspense>
        )}
      </header>
      <SnackCategories tone="sand" />
      <div id="snacks-list" className="container-page scroll-mt-20 py-6 sm:py-8">
        {products.length > 0 ? (
          <Suspense fallback={<><h2 className="mb-4 text-2xl text-green">All snacks</h2><ProductGrid products={products} /></>}>
            <Catalogue products={products} categories={categories} zones={zones} />
          </Suspense>
        ) : (
          settings.whatsapp && <ButtonLink href={whatsappLink(settings.whatsapp, "Hi! I would like to order snacks. What is ready today?")}>Order Snacks on WhatsApp</ButtonLink>
        )}
      </div>
      <Section title="How far our snacks travel" intro="Distances are by road from our kitchen." tone="green">
        <DeliveryBands zones={zones} />
      </Section>
      <Reviews />
      <Section title="Can't find a snack?" intro="Ask us about bulk packs, festival orders or anything else.">
        <ContactButtons reason="SNACKS" />
      </Section>
    </>
  );
}
