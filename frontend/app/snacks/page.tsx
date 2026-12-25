import { ButtonLink } from "@/components/button-link";
import { PageHeader, Section } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { getDeliveryZones, getProducts } from "@/features/snacks/api";
import { DeliveryBands } from "@/features/snacks/delivery-bands";
import { ProductGrid } from "@/features/snacks/product-grid";
import { whatsappLink } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/snacks", "Andhra snacks", "Traditional Andhra snacks from Zodokarte's kitchen in Hyderabad, and how far each kind can travel.");

export default async function SnacksPage() {
  const [products, zones, settings] = await Promise.all([getProducts(), getDeliveryZones(), getSettings()]);
  return (
    <>
      <PageHeader title="Andhra snacks">
        <p>{products.length > 0 ? "Online ordering is on its way. Until then, order on WhatsApp." : "Our online snacks list is on its way. Until then, ask us on WhatsApp what is ready."}</p>
      </PageHeader>
      <div className="container-page pb-16">
        {products.length > 0 && <div className="mb-10"><ProductGrid products={products} /></div>}
        {settings.whatsapp && <ButtonLink href={whatsappLink(settings.whatsapp, "Hi! I would like to order snacks. What is ready today?")}>Order Snacks on WhatsApp</ButtonLink>}
      </div>
      <Section title="How far our snacks travel" intro="Distances are by road from our kitchen." tone="green">
        <DeliveryBands zones={zones} />
      </Section>
    </>
  );
}
