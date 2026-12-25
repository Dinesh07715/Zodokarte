import type { Metadata } from "next";
import { PageHeader } from "@/components/section";
import { Checkout } from "@/features/orders/checkout";
import { getSettings } from "@/features/settings/api";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  const { snackPolicy } = await getSettings();
  return (
    <>
      <PageHeader title="Checkout" />
      <div className="container-page pb-20">
        <Checkout policy={snackPolicy} />
      </div>
    </>
  );
}
