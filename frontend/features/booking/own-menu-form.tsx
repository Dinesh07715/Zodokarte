"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, TextArea, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { CustomiseSkeleton } from "@/components/site-skeletons";
import { DishPhoto } from "@/features/catering/dish-photo";
import { request } from "@/lib/browser-api";
import { bookingWindow } from "./api";
import { NO_OWN, NO_WISHES, OWN_MENU, saveMenuWishes, useMenuWishes, type OwnDishes } from "./menu-wishes";

const MAX_OTHERS = 20;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Every dish chosen one by one. It is booked like a menu, but staff set its price. */
export function OwnMenuForm({ courses, photos }: { courses: { name: string; dishes: string[] }[]; /** By dish. */ photos: Record<string, string> }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  const wishes = useMenuWishes(OWN_MENU);
  const [other, setOther] = useState("");
  const [isAsked, setIsAsked] = useState(false);
  const { data } = query;
  if (!data) {
    return (
      <LoadState query={query} label="the dishes">
        <CustomiseSkeleton />
      </LoadState>
    );
  }
  if (!data.isOpen || !data.takesOwnMenus) {
    return (
      <div className="space-y-5 text-lg">
        <p>Your own menu cannot be booked online at the moment. Please contact us, and we will plan it with you.</p>
        <ButtonLink href="/catering">See our menus</ButtonLink>
      </div>
    );
  }
  const known = courses.flatMap((course) => course.dishes.map((name) => ({ name, course: course.name })));
  const { others, ...kept } = wishes.own ?? NO_OWN;
  // The kitchen may have dropped a dish since.
  const dishes = kept.dishes.filter((dish) => known.some(({ name }) => name === dish.name));
  const save = (part: Partial<OwnDishes>) => saveMenuWishes(OWN_MENU, { ...wishes, own: { dishes, others, ...part } });
  const isChosen = (name: string) => dishes.some((dish) => dish.name === name);
  const count = dishes.length + others.length;
  // Always in course order, whatever was chosen first.
  const choose = (name: string, isOn: boolean) => save({ dishes: known.filter((dish) => (dish.name === name ? isOn : isChosen(dish.name))) });
  /** What is typed but not added yet counts too: nobody should lose a dish by forgetting the button. */
  const withOther = (): OwnDishes => {
    const name = other.trim();
    const listed = known.find((dish) => same(dish.name, name));
    if (!name || (listed ? isChosen(listed.name) : others.some((o) => same(o, name)) || others.length >= MAX_OTHERS)) return { dishes, others };
    return listed ? { dishes: known.filter((dish) => dish === listed || isChosen(dish.name)), others } : { dishes, others: [...others, name] };
  };
  const add = () => {
    save(withOther());
    setOther("");
  };
  return (
    <form
      noValidate
      className="grid items-start gap-10 lg:grid-cols-[1.5fr_1fr]"
      onSubmit={(event) => {
        event.preventDefault();
        setIsAsked(true);
        const own = withOther();
        if (own.dishes.length + own.others.length === 0) return;
        add();
        router.push(`/catering/book?menu=${OWN_MENU}`);
      }}
    >
      <div className="min-w-0 space-y-8">
        {courses.map((course) => (
          <fieldset key={course.name} className="min-w-0">
            <legend className="mb-3 font-display text-2xl text-green">{course.name}</legend>
            <div className="flex flex-wrap gap-3">
              {course.dishes.map((name) => (
                <label key={name} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-muted bg-white px-4 py-2 font-medium has-checked:border-green has-checked:bg-green has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-spice">
                  <input type="checkbox" checked={isChosen(name)} onChange={(e) => choose(name, e.target.checked)} className="size-5 accent-terracotta outline-none" />
                  <DishPhoto src={photos[name]} />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <fieldset className="min-w-0">
          <legend className="mb-3 font-display text-2xl text-green">Other dishes</legend>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              className="min-w-0 grow basis-56"
              label="A dish that is not on our list"
              maxLength={100}
              value={other}
              disabled={others.length >= MAX_OTHERS}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // Adds the dish, and does not send the form.
                e.preventDefault();
                add();
              }}
            />
            <Button variant="secondary" disabled={!other.trim()} onClick={add}>
              Add dish
            </Button>
          </div>
        </fieldset>
        <TextArea label="Special food requirements (optional)" hint="For example: no garlic, less oil, a dish for children." maxLength={1000} value={wishes.requirements} onChange={(e) => saveMenuWishes(OWN_MENU, { ...wishes, requirements: e.target.value })} />
      </div>
      <section aria-labelledby="own-menu" className="space-y-4 rounded-lg bg-sand p-6 lg:sticky lg:top-24">
        <h2 id="own-menu" className="text-2xl text-green">Your menu</h2>
        <p role="status">{count === 0 ? "No dishes yet." : `${count} ${count === 1 ? "dish" : "dishes"}`}</p>
        {count > 0 && (
          <ul className="divide-y divide-line border-y border-line [overflow-wrap:anywhere]">
            {[...dishes.map((dish) => ({ name: dish.name, remove: () => choose(dish.name, false) })), ...others.map((name) => ({ name, remove: () => save({ others: others.filter((o) => o !== name) }) }))].map(({ name, remove }) => (
              <li key={name} className="flex items-center justify-between gap-3">
                {name}
                <button type="button" onClick={remove} className="min-h-12 shrink-0 cursor-pointer font-semibold text-terracotta underline underline-offset-4">
                  Remove<span className="sr-only"> {name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p>The price depends on your dishes. We set it after you book. You see it before you pay.</p>
        {isAsked && count === 0 && <p role="alert" className="font-medium text-terracotta">Please choose at least one dish.</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Continue to booking</Button>
          {count > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
                saveMenuWishes(OWN_MENU, NO_WISHES);
                setIsAsked(false);
              }}
            >
              Start again
            </Button>
          )}
        </div>
      </section>
    </form>
  );
}
