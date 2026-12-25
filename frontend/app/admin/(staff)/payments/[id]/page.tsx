import { AdminPaymentPage } from "@/features/admin/payments-page";

export const metadata = { title: "Payment" };

export default function Page({ params }: PageProps<"/admin/payments/[id]">) {
  return <AdminPaymentPage params={params} />;
}
