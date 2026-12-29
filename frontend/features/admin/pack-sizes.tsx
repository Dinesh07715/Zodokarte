"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { adminProduct, requestChange, type AdminProduct } from "./api";

/** The packs every snack is offered in. */
export const SIZES = ["250 g", "500 g", "1 kg"];

/** "250g", "250 gm" and a bare "250" are all 250 g. */
function grams(label: string): number | null {
  const [, amount, unit = "g"] = /^(\d+(?:\.\d+)?)\s*(kgs?|g|gms?|grams?)?$/i.exec(label.trim()) ?? [];
  return amount ? Number(amount) * (unit.toLowerCase().startsWith("k") ? 1000 : 1) : null;
}
const packOf = (product: AdminProduct, size: string) => product.variants.find(({ label }) => label === size || grams(label) === grams(size));
export const missingSizes = (product: AdminProduct) => SIZES.filter((size) => !packOf(product, size));

/** By size. A size without a price is not sold. */
export type Packs = Record<string, { price: string; stock: string }>;
const EMPTY = { price: "", stock: "" };
export const hasPack = (packs: Packs) => Object.values(packs).some(({ price }) => price.trim());

type Send = (method: "POST", path: `/${string}`, body: object) => Promise<AdminProduct>;
/** Adds what the product does not have yet, so that a failed attempt can be repeated. */
export async function addPacks(product: AdminProduct, packs: Packs, send: Send): Promise<AdminProduct> {
  let now = product;
  for (const [label, { price, stock }] of Object.entries(packs)) {
    if (!price.trim()) continue;
    const path = `/admin/products/${product.id}/variants` as const;
    if (!packOf(now, label)) now = await send("POST", path, { label, price, isActive: true });
    const pack = packOf(now, label)!;
    if (pack.quantity === 0 && Number(stock) > 0) now = await send("POST", `${path}/${pack.id}/stock`, { change: Number(stock) });
  }
  return now;
}

export const PackSizes = ({ sizes, value, onChange }: { sizes: string[]; value: Packs; onChange: (value: Packs) => void }) => (
  <div className="divide-y divide-line">
    {sizes.map((size) => {
      const { price, stock } = value[size] ?? EMPTY;
      const set = (change: Partial<typeof EMPTY>) => onChange({ ...value, [size]: { price, stock, ...change } });
      return (
        <div key={size} role="group" aria-label={size} className="grid grid-cols-2 items-end gap-x-4 gap-y-2 py-4 sm:grid-cols-[6rem_1fr_1fr]">
          <p className="text-xl font-semibold text-green max-sm:col-span-2 sm:pb-3">{size}</p>
          <TextField label="Price in rupees" inputMode="decimal" required={!!stock} value={price} onChange={(e) => set({ price: e.target.value })} />
          <TextField label="Packs to sell" inputMode="numeric" pattern="[0-9]+" required={!!price} value={stock} onChange={(e) => set({ stock: e.target.value })} />
        </div>
      );
    })}
  </div>
);

/** The usual sizes that a product does not have yet. */
export function AddMissingSizes({ product, queryKey }: { product: AdminProduct; queryKey: unknown[] }) {
  const client = useQueryClient();
  const [packs, setPacks] = useState<Packs>({});
  const add = useMutation({
    mutationFn: () =>
      addPacks(product, packs, async (method, path, body) => {
        const answer = await requestChange(adminProduct, method, path, body);
        client.setQueryData(queryKey, answer);
        return answer;
      }),
    onSuccess: () => setPacks({}),
  });
  const sizes = missingSizes(product);
  if (sizes.length === 0) return null;
  return (
    <form
      aria-label="Add the other sizes"
      className="mt-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate();
      }}
    >
      <h3 className="text-xl text-green">Add the other sizes</h3>
      <p className="text-muted">Customers see each size once it has a price.</p>
      <PackSizes sizes={sizes} value={packs} onChange={setPacks} />
      <Button type="submit" disabled={!hasPack(packs)} busy={add.isPending}>
        Add these sizes
      </Button>
      <ErrorNotice error={add.error} />
    </form>
  );
}
