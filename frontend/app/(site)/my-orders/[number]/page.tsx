import type { Metadata } from "next";
import { Suspense } from "react";
import { MyOrder, MyOrderLoading } from "@/features/orders/my-orders";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default function MyOrderPage({ params }: PageProps<"/my-orders/[number]">) {
  return (
    <Suspense fallback={<MyOrderLoading />}>
      <MyOrder params={params} />
    </Suspense>
  );
}
