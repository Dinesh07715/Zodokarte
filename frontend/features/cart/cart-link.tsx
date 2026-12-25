"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCart } from "./api";

export function CartLink() {
  const count = useCart().data?.itemCount ?? 0;
  return (
    <Link href="/cart" aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "pack" : "packs"}` : "Cart"} title="Cart" className="relative grid size-12 shrink-0 place-items-center rounded-md text-green hover:bg-sand">
      <ShoppingBag aria-hidden />
      {count > 0 && <span className="absolute top-0.5 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-terracotta px-1 text-xs font-semibold text-white">{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}
