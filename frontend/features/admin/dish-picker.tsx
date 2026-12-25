import { Checkbox } from "@/components/form";

export interface PickableDish {
  id: string;
  name: string;
  course: string;
}

/** Tick what is served, course by course. Dishes already chosen keep their order; new ones follow. */
export function DishPicker({ dishes, chosen, onChange }: { dishes: PickableDish[]; chosen: string[]; onChange: (chosen: string[]) => void }) {
  const courses = Map.groupBy(dishes, (dish) => dish.course);
  return (
    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
      {[...courses].map(([course, options]) => (
        <fieldset key={course} className="border-t border-line pt-3">
          <legend className="float-left mb-1 w-full font-semibold text-green">{course}</legend>
          <div className="clear-both">
            {options.map(({ id, name }) => (
              <Checkbox key={id} label={name} checked={chosen.includes(id)} onChange={(e) => onChange(e.target.checked ? [...chosen, id] : chosen.filter((other) => other !== id))} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
