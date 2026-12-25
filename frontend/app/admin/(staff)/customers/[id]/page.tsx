import { CustomerPage } from "@/features/admin/customers-page";

export const metadata = { title: "Customer" };

export default function Page({ params }: PageProps<"/admin/customers/[id]">) {
  return <CustomerPage params={params} />;
}
