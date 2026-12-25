import { ProductPage } from "@/features/admin/product-page";

export const metadata = { title: "Product" };

export default function Page({ params }: PageProps<"/admin/products/[id]">) {
  return <ProductPage params={params} />;
}
