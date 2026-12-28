"use client";

import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { Select, TextField } from "@/components/form";
import { EVENTS } from "@/features/catering/events";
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
interface Suggestions {
  title: string;
  names: string[];
}

/**
 * The categories there are, the other kinds of food and event on the website, and one's own words.
 * What is chosen may not exist yet: `save` makes it and gives its id.
 */
function useCategoryChoice(path: "menu-categories" | "product-categories", query: UseQueryResult<Named[]>, suggestions: Suggestions[]) {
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
  const others = suggestions.map(({ title, names }) => ({ title, names: names.filter((name) => !existing.some((one) => same(one.name, name))) })).filter(({ names }) => names.length > 0);
  return { existing, others, save };
}
type Choice = ReturnType<typeof useCategoryChoice>;

const EVENT_NAMES: Suggestions = { title: "Events", names: EVENTS.map(({ name }) => name) };
export const useMenuCategoryChoice = () => useCategoryChoice("menu-categories", useGroups("menu-categories"), [EVENT_NAMES]);
export function useProductCategoryChoice() {
  const courses = useGroups("courses");
  return useCategoryChoice("product-categories", useCategories(), [{ title: "Dishes", names: courses.data?.map(({ name }) => name) ?? [] }, EVENT_NAMES]);
}

export function CategoryField({ choice: { existing, others }, value, onChange }: { choice: Choice; value: string; onChange: (value: string) => void }) {
  const [isAdding, setIsAdding] = useState(false);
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
        {others.map(({ title, names }) => (
          <optgroup key={title} label={title}>
            {names.map((name) => (
              <option key={name} value={NEW + name}>
                {name}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={NEW}>Add a new category…</option>
      </Select>
      {isWriting && <TextField label="New category" required maxLength={100} value={value.slice(NEW.length)} onChange={(e) => onChange(NEW + e.target.value)} />}
    </div>
  );
}
