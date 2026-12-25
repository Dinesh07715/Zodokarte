import type { Metadata } from "next";
import { PageHeader } from "@/components/section";
import { CartPage } from "@/features/cart/cart-page";
import { getSettings } from "@/features/settings/api";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

export default async function Page() {
  const { whatsapp } = await getSettings();
  return (
    <>
      <PageHeader title="Your cart" />
      <div className="container-page pb-20">
        <CartPage whatsapp={whatsapp} />
      </div>
    </>
  );
}
