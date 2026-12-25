import { AdminCallbackPage } from "@/features/admin/callbacks-page";

export const metadata = { title: "Callback request" };

export default function Page({ params }: PageProps<"/admin/callbacks/[id]">) {
  return <AdminCallbackPage params={params} />;
}
