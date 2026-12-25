import Image from "next/image";
import { rupees } from "@/lib/format";
import type { Product } from "./api";

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.slug} className="overflow-hidden rounded-lg border border-line bg-white text-charcoal">
          {product.image && (
            <div className="relative aspect-[4/3] bg-sand">
              <Image src={product.image.url} alt={product.image.alt} fill sizes="(min-width: 1024px) 270px, (min-width: 640px) 50vw, 100vw" className="object-cover" />
            </div>
          )}
          <div className="p-5">
            <h3 className="text-xl text-green">{product.name}</h3>
            <p className="mt-1">
              <strong className="font-semibold text-terracotta">{product.packs.length > 1 && "From "}{rupees(product.fromPrice)}</strong> for {product.packs[0]}
            </p>
            {product.description && <p className="mt-2 text-muted">{product.description}</p>}
            {!product.inStock && <p className="mt-2 font-semibold">Out of stock</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
