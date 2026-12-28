"use client";

import Image from "next/image";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/form";
import { TextLink } from "@/components/section";
import { rupees } from "@/lib/format";
import type { BookableMenu } from "./booking-wizard";
import { OWN_MENU } from "./menu-wishes";

export const fitsMenu = (menu: BookableMenu, guests: number) => guests >= menu.minGuests && guests <= menu.maxGuests;
/** Before changes and extras. What is charged comes from the API. */
const menuTotal = (menu: BookableMenu, guests: number) => rupees(Number(menu.pricePerPerson) * guests);
const PRICE_LATER = "We set the price after we check your dishes";

interface MenuChoiceProps {
  menus: BookableMenu[];
  guests: number;
  chosen: string | null;
  onChoose: (slug: string) => void;
  canMakeOwn?: boolean;
}

export function MenuChoice({ menus, guests, chosen, onChoose, canMakeOwn }: MenuChoiceProps) {
  const id = useId();
  const comparable = menus.filter((menu) => menu.pricePerPerson !== null && fitsMenu(menu, guests));
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-lg">Your date is free. Menus for {guests} guests:</legend>
      {comparable.length > 1 && <CompareMenus menus={comparable} guests={guests} chosen={chosen} onChoose={onChoose} />}
      <div className="grid gap-3">
        {menus.map((menu) => {
          const fits = fitsMenu(menu, guests);
          return (
            <div key={menu.slug} className="relative flex gap-3 rounded-lg border border-line bg-white p-4 has-checked:border-green has-checked:ring-1 has-checked:ring-green">
              <input id={`${id}-${menu.slug}`} aria-describedby={`${id}-${menu.slug}-about`} type="radio" name="menu" checked={chosen === menu.slug} disabled={!fits} onChange={() => onChoose(menu.slug)} className="relative z-10 mt-1.5 size-5 shrink-0 accent-green" />
              <div className="grow">
                {/* The whole card can be tapped. */}
                <label htmlFor={`${id}-${menu.slug}`} className="text-lg font-semibold after:absolute after:inset-0">
                  {menu.name}
                </label>
                <div id={`${id}-${menu.slug}-about`}>
                  <p>
                    {menu.pricePerPerson === null ? PRICE_LATER : <><strong className="font-semibold text-terracotta">{rupees(menu.pricePerPerson)}</strong> per plate</>}
                    {menu.pricePerPerson !== null && fits && `, ${menuTotal(menu, guests)} for ${guests} guests`}
                  </p>
                  {menu.description && <p>{menu.description}</p>}
                  <p className="text-muted">
                    {menu.courses.flatMap((course) => course.dishes).join(", ")}
                  </p>
                  <p className={fits ? "text-muted" : "font-medium"}>
                    For {menu.minGuests} to {menu.maxGuests} guests
                  </p>
                </div>
              </div>
              {menu.image && (
                <div className="relative hidden aspect-[4/3] w-32 shrink-0 self-start overflow-hidden rounded-md bg-sand sm:block">
                  <Image src={menu.image.url} alt={menu.image.alt} fill sizes="128px" className="object-cover" />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {canMakeOwn && <p className="mt-5"><TextLink href={`/catering/${OWN_MENU}`}>{menus.some((menu) => menu.slug === OWN_MENU) ? "Change the dishes of your own menu" : "Or make your own menu"}</TextLink></p>}
    </fieldset>
  );
}

/** The menu that has been chosen, and nothing about the others. `change` leads to those. */
export function ChosenMenu({ menu, guests, change }: { menu: BookableMenu; guests: number | null; change: ReactNode }) {
  return (
    <section aria-labelledby="chosen-menu" className="flex gap-4 rounded-lg border border-line bg-white p-5">
      <div className="min-w-0 grow">
        <p className="text-muted">Your menu</p>
        <h3 id="chosen-menu" className="text-xl text-green">{menu.name}</h3>
        <p className="mt-1">
          {menu.pricePerPerson === null ? PRICE_LATER : <><strong className="font-semibold text-terracotta">{rupees(menu.pricePerPerson)}</strong> per plate</>}
          {menu.pricePerPerson !== null && guests !== null && `, ${menuTotal(menu, guests)} for ${guests} guests`}
        </p>
        <p className="mt-1 text-muted">{menu.courses.flatMap((course) => course.dishes).join(", ")}</p>
        <div className="mt-3">{change}</div>
      </div>
      {menu.image && (
        <div className="relative hidden aspect-[4/3] w-32 shrink-0 self-start overflow-hidden rounded-md bg-sand sm:block">
          <Image src={menu.image.url} alt={menu.image.alt} fill sizes="128px" className="object-cover" />
        </div>
      )}
    </section>
  );
}

/** One column for each menu that can feed the guests, one row for each course. */
function CompareMenus({ menus, guests, chosen, onChoose }: MenuChoiceProps) {
  const courses = [...new Set(menus.flatMap((menu) => menu.courses.map((course) => course.name)))];
  const row = (name: string, value: (menu: BookableMenu) => ReactNode) => (
    <tr key={name} className="border-t border-line align-top">
      <th scope="row" className="sticky left-0 bg-white p-3 text-left font-medium">{name}</th>
      {menus.map((menu) => (
        <td key={menu.slug} className="p-3">{value(menu)}</td>
      ))}
    </tr>
  );
  return (
    <details className="mb-5 rounded-lg border border-line bg-white">
      <summary className="min-h-12 cursor-pointer p-3 font-semibold text-green">Compare these menus side by side</summary>
      <div role="region" aria-label="Menus side by side" tabIndex={0} className="relative overflow-x-auto border-t border-line">
        <table className="w-max">
          <thead>
            <tr className="align-top">
              <th scope="col" className="sticky left-0 max-w-28 bg-white p-3 text-left font-medium">Menu</th>
              {menus.map((menu) => (
                <th key={menu.slug} scope="col" className="w-48 max-w-48 p-3 text-left font-semibold">{menu.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row("Per plate", (menu) => rupees(menu.pricePerPerson!))}
            {row(`${guests} guests`, (menu) => menuTotal(menu, guests))}
            {courses.map((name) => row(name, (menu) => menu.courses.find((course) => course.name === name)?.dishes.join(", ") ?? <span className="text-muted">None</span>))}
            {row("Choose", (menu) =>
              chosen === menu.slug ? (
                <span className="font-semibold text-green">Chosen</span>
              ) : (
                <Button variant="secondary" className="px-3" onClick={() => onChoose(menu.slug)}>
                  Choose<span className="sr-only"> {menu.name}</span>
                </Button>
              ),
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}
