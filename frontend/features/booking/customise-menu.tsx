"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, TextArea } from "@/components/form";
import { LoadState } from "@/components/loading";
import { CustomiseSkeleton } from "@/components/site-skeletons";
import { request } from "@/lib/browser-api";
import { rupees } from "@/lib/format";
import { bookingWindow } from "./api";
import { DishChoices } from "./dish-choices";
import { WishList } from "./menu-request";
import { NO_WISHES, saveMenuWishes, toMenuRequest, unfinished, useMenuWishes, type MenuWishes } from "./menu-wishes";

interface CustomisableMenu {
  slug: string;
  name: string;
  pricePerPerson: string;
  courses: { name: string; dishes: string[] }[];
}

/** Wishes for a menu, before the booking they are sent with. */
export function CustomiseMenu({ menu }: { menu: CustomisableMenu }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  const wishes = useMenuWishes(menu.slug);
  const [isAsked, setIsAsked] = useState(false);
  const { data } = query;
  if (!data) {
    return (
      <LoadState query={query} label="your menu">
        <CustomiseSkeleton />
      </LoadState>
    );
  }
  const book = `/catering/book?menu=${menu.slug}`;
  if (!data.isOpen || !data.takesMenuRequests) {
    return (
      <div className="space-y-5 text-lg">
        <p>Menu changes cannot be requested online at the moment. Please contact us, and we will plan your menu with you.</p>
        <ButtonLink href={book}>Continue with the original package</ButtonLink>
      </div>
    );
  }
  const change = (part: Partial<MenuWishes>) => saveMenuWishes(menu.slug, { ...wishes, ...part });
  const dishes = menu.courses.flatMap((course) => course.dishes);
  const isOnMenu = (dish: string) => dishes.includes(dish);
  const body = toMenuRequest(wishes, isOnMenu);
  const isEmpty = dishes.length > 0 && dishes.every((dish) => wishes.changes[dish] === null);
  const isIncomplete = unfinished(wishes).some(isOnMenu);
  return (
    <form
      noValidate
      className="grid items-start gap-10 lg:grid-cols-[1.5fr_1fr]"
      onSubmit={(event) => {
        event.preventDefault();
        setIsAsked(true);
        if (isEmpty || isIncomplete) return;
        // The menu may have lost a dish since.
        change({ changes: Object.fromEntries(Object.entries(wishes.changes).filter(([dish]) => isOnMenu(dish))) });
        router.push(book);
      }}
    >
      <div className="min-w-0 space-y-8">
        <section>
          <h2 className="mb-1 text-2xl text-green">Items in this package</h2>
          <p className="mb-4 text-muted">Keep an item, ask us to remove it, or write what you would like instead.</p>
          <DishChoices courses={menu.courses} changes={wishes.changes} onChange={(changes) => change({ changes })} isChecked={isAsked} />
        </section>
        <TextArea label="Special food requirements (optional)" hint="For example: no garlic, less oil, a dish for children." maxLength={1000} value={wishes.requirements} onChange={(e) => change({ requirements: e.target.value })} />
      </div>
      <section aria-labelledby="your-changes" className="space-y-4 rounded-lg bg-sand p-6 lg:sticky lg:top-24">
        <h2 id="your-changes" className="text-2xl text-green">Your requested changes</h2>
        {body ? <WishList {...body} /> : <p>None yet. You get the original package.</p>}
        <p className="border-t border-line pt-4">
          Original package: <strong className="font-semibold text-terracotta">{rupees(menu.pricePerPerson)}</strong> per person
        </p>
        <p>The price stays the same when items are removed. We check your changes after you book, and tell you if any of them cost extra. You see the final menu and price before you pay.</p>
        {isAsked && isEmpty && <p role="alert" className="font-medium text-terracotta">Please keep at least one item.</p>}
        {isAsked && isIncomplete && <p role="alert" className="font-medium text-terracotta">Please write what you would like instead, or choose Keep or Remove.</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Continue to booking</Button>
          {(Object.keys(wishes.changes).length > 0 || wishes.requirements) && (
            <Button
              variant="secondary"
              onClick={() => {
                saveMenuWishes(menu.slug, NO_WISHES);
                setIsAsked(false);
              }}
            >
              Clear my changes
            </Button>
          )}
        </div>
      </section>
    </form>
  );
}
