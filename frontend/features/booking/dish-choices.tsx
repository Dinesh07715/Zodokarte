import { useId } from "react";
import { TextField } from "@/components/form";
import type { MenuWishes } from "./menu-wishes";

interface DishChoicesProps {
  courses: { name: string; dishes: string[] }[];
  changes: MenuWishes["changes"];
  onChange: (changes: MenuWishes["changes"]) => void;
  /** Says which replacements are still empty. */
  isChecked: boolean;
}

/** Keep, remove or replace each dish. For the customer who asks, and for staff who decide. */
export function DishChoices({ courses, changes, onChange, isChecked }: DishChoicesProps) {
  const id = useId();
  const set = (dish: string, wish: string | null | undefined) => {
    const next = { ...changes };
    if (wish === undefined) delete next[dish];
    else next[dish] = wish;
    onChange(next);
  };
  return (
    <div className="divide-y divide-line border-y border-line">
      {courses.flatMap((course) =>
        course.dishes.map((dish) => {
          const wish = changes[dish];
          const options = [
            { name: "Keep", isChosen: wish === undefined, onChoose: () => set(dish, undefined) },
            { name: "Remove", isChosen: wish === null, onChoose: () => set(dish, null) },
            { name: "Replace", isChosen: typeof wish === "string", onChoose: () => set(dish, "") },
          ];
          return (
            <fieldset key={dish} className="min-w-0 py-4">
              <legend className="sr-only">{dish}</legend>
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <p aria-hidden className="min-w-0">
                  <span className={`text-lg font-medium ${wish === undefined ? "" : "line-through decoration-terracotta decoration-2"}`}>{dish}</span>
                  <span className="block text-muted">{course.name}</span>
                </p>
                <div className="grid w-full grid-cols-3 overflow-hidden rounded-md border border-muted sm:w-72">
                  {options.map(({ name, isChosen, onChoose }) => (
                    <label key={name} className="flex min-h-12 cursor-pointer items-center justify-center border-l border-line bg-white px-2 font-medium first:border-l-0 has-checked:bg-green has-checked:text-white has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-spice">
                      <input type="radio" name={`${id}-${dish}`} checked={isChosen} onChange={onChoose} className="sr-only" />
                      {name}
                    </label>
                  ))}
                </div>
              </div>
              {typeof wish === "string" && (
                <TextField
                  className="mt-3"
                  label={`Instead of ${dish}`}
                  maxLength={200}
                  value={wish}
                  error={isChecked && !wish.trim() ? `Write what you would like instead of ${dish}.` : undefined}
                  onChange={(e) => set(dish, e.target.value)}
                />
              )}
            </fieldset>
          );
        }),
      )}
    </div>
  );
}
