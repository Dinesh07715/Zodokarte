"use client";

import { useId, useState } from "react";
import type { Pack } from "./schemas";

/** The chosen pack: at first the cheapest that is in stock. */
export function usePack(variants: Pack[]) {
  const [id, setId] = useState<string>();
  return [variants.find((v) => v.id === id) ?? variants.find((v) => v.inStock) ?? variants[0], setId] as const;
}

/** The packs side by side. */
export function PackChoice({ variants, value, onChange, isSmall }: { variants: Pack[]; value?: string; onChange: (id: string) => void; isSmall?: boolean }) {
  const name = useId();
  return (
    <fieldset>
      <legend className={isSmall ? "sr-only" : "mb-2 font-medium"}>Pack</legend>
      <div className={`flex flex-wrap ${isSmall ? "gap-1" : "gap-3"}`}>
        {variants.map((v) => (
          <label
            key={v.id}
            className={`relative grid cursor-pointer place-items-center rounded-md border border-muted bg-white text-center font-medium has-checked:border-green has-checked:bg-green has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-terracotta ${isSmall ? "min-h-8 grow px-1 text-sm whitespace-nowrap" : "min-h-10 px-4"}`}
          >
            <input type="radio" name={name} checked={v.id === value} onChange={() => onChange(v.id)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            <span>
              {v.label}
              {!v.inStock && <span className={isSmall ? "sr-only" : "block text-sm"}> Out of stock</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
