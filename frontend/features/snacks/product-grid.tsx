import { ProductCard } from "./product-card";
import type { Product } from "./schemas";

export const ProductGrid = ({ products }: { products: Product[] }) => (
  <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
    {products.map((product) => (
      <ProductCard key={product.slug} product={product} />
    ))}
  </ul>
);
