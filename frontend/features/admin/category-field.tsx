"use client";

import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Select, TextField } from "@/components/form";
import { request } from "@/lib/browser-api";
import { adminCategories, groups, requestChange } from "./api";

export const useGroups = (path: "courses" | "menu-categories") => useQuery({ queryKey: ["admin", path], queryFn: () => request(groups, "GET", `/admin/${path}`) });
export const useCategories = () => useQuery({ queryKey: ["admin", "product-categories"], queryFn: () => request(adminCategories, "GET", "/admin/product-categories") });

/** Before the name of a category that has still to be made. Ids never start with it. */
const NEW = "+";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
interface Named {
  id: string;
  name: string;
}

/**
 * The categories there are, and one's own words.
 * What is chosen may not exist yet: `save` makes it and gives its id.
 */
function useCategoryChoice(path: "menu-categories" | "product-categories", query: UseQueryResult<Named[]>) {
  const client = useQueryClient();
  const existing = query.data ?? [];
  const save = async (value: string): Promise<string | null> => {
    if (!value.startsWith(NEW)) return value || null;
    const name = value.slice(NEW.length).trim();
    const known = existing.find((one) => same(one.name, name));
    if (known) return known.id;
    const body = { name, sortOrder: existing.length + 1, ...(path === "product-categories" && { isActive: true }) };
    const schema = path === "product-categories" ? adminCategories : groups;
    const answer: Named[] = await requestChange(schema, "POST", `/admin/${path}`, body);
    client.setQueryData(["admin", path], answer);
    return answer.find((one) => same(one.name, name))!.id;
  };
  /** Of what is chosen, also before it is made. */
  const nameOf = (value: string) => (value.startsWith(NEW) ? value.slice(NEW.length) : existing.find(({ id }) => id === value)?.name);
  return { existing, nameOf, save };
}
type Choice = ReturnType<typeof useCategoryChoice>;

export const useMenuCategoryChoice = () => useCategoryChoice("menu-categories", useGroups("menu-categories"));
/** Snacks have their own categories, apart from those of catering. */
export const useProductCategoryChoice = () => useCategoryChoice("product-categories", useCategories());

export function CategoryField({ choice: { existing }, value, onChange }: { choice: Choice; value: string; onChange: (value: string) => void }) {
  // Words of their own that were kept over a reload.
  const [isAdding, setIsAdding] = useState(value.startsWith(NEW));
  // Once it is saved, the value is its id.
  const isWriting = isAdding && value.startsWith(NEW);
  return (
    <div className="space-y-4">
      <Select
        label="Category"
        value={isWriting ? NEW : value}
        onChange={(e) => {
          setIsAdding(e.target.value === NEW);
          onChange(e.target.value);
        }}
      >
        <option value="">No category</option>
        {existing.length > 0 && (
          <optgroup label="Your categories">
            {existing.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </optgroup>
        )}
        <option value={NEW}>Add a new category…</option>
      </Select>
      {isWriting && <TextField label="New category" required maxLength={100} value={value.slice(NEW.length)} onChange={(e) => onChange(NEW + e.target.value)} />}
    </div>
  );
}
