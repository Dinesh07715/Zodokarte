import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/form";
import { MyOrder } from "@/features/orders/my-orders";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default function MyOrderPage({ params }: PageProps<"/my-orders/[number]">) {
  return (
    <Suspense fallback={<div className="container-page py-16"><Loading /></div>}>
      <MyOrder params={params} />
    </Suspense>
  );
}
