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
import { whatsappLink } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/snacks", "South Indian snacks from our kitchen in Hyderabad", "Traditional South Indian snacks from Zodokarte's kitchen in Hyderabad, and how far each kind can travel.");

export default async function SnacksPage() {
  const [products, categories, zones, settings] = await Promise.all([getProducts(), getSnackCategories(), getDeliveryZones(), getSettings()]);
  return (
    <>
      <BreadcrumbData trail={[["Snacks", "/snacks"]]} />
      <header className="container-page py-8 text-center sm:py-10">
        <h1 className="text-4xl text-green sm:text-5xl">South Indian snacks</h1>
        <p className="mt-3 text-lg text-muted">{products.length > 0 ? "What we can send depends on the distance by road from our kitchen." : "Our online snacks list is on its way. Until then, ask us what is ready."}</p>
      </header>
      <SnackCategories tone="sand" />
      <div id="snacks-list" className="container-page scroll-mt-20 py-10 sm:py-14">
        {products.length > 0 ? (
          <Suspense fallback={<><h2 className="mb-6 text-3xl text-green">All snacks</h2><ProductGrid products={products} /></>}>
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
