import { AdminOrderPage } from "@/features/admin/orders-page";

export const metadata = { title: "Snack order" };

export default function Page({ params }: PageProps<"/admin/orders/[number]">) {
  return <AdminOrderPage params={params} />;
}
