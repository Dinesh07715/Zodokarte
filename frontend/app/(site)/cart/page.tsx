import type { Metadata } from "next";
import { PageHeader } from "@/components/section";
import { CartPage } from "@/features/cart/cart-page";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

export default function Page() {
  return (
    <>
      <PageHeader title="Your cart" />
      <div className="container-page pb-20">
        <CartPage />
      </div>
    </>
  );
}
