import { ProductCard } from "./product-card";
import type { Product } from "./schemas";

export const ProductGrid = ({ products }: { products: Product[] }) => (
  <ul className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
    {products.map((product) => (
      <ProductCard key={product.slug} product={product} />
    ))}
  </ul>
);
