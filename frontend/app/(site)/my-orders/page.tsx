import type { Metadata } from "next";
import { MyOrders } from "@/features/orders/my-orders";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };

export default function MyOrdersPage() {
  return <MyOrders />;
}
