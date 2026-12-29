"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/form";
import { hasFailed, LoadingArea } from "@/components/loading";
import { TextLink } from "@/components/section";
import { BookingFormSkeleton } from "@/components/site-skeletons";
import { useContact } from "@/features/contact/contact-provider";
import { request } from "@/lib/browser-api";
import { whatsappLink } from "@/lib/format";
import { bookingWindow } from "./api";
import { BookingWizard, type BookableMenu, type BookingRules } from "./booking-wizard";
import { OWN_MENU, useMenuWishes, type OwnDishes } from "./menu-wishes";

/** The customer's own dishes, booked like any other menu. The API asks for as many guests as the smallest menu does. */
const toMenu = (own: OwnDishes, menus: BookableMenu[], rules: BookingRules): BookableMenu => ({
  slug: OWN_MENU,
  name: "Your own menu",
  description: null,
  image: null,
  pricePerPerson: null,
  minGuests: Math.max(rules.minGuests, Math.min(...menus.map((menu) => menu.minGuests), rules.maxGuests)),
  maxGuests: rules.maxGuests,
  meals: ["LUNCH", "DINNER"],
  courses: [
    ...[...Map.groupBy(own.dishes, (dish) => dish.course)].map(([name, dishes]) => ({ name, dishes: dishes.map((dish) => dish.name) })),
    ...(own.others.length > 0 ? [{ name: "Other dishes", dishes: own.others }] : []),
  ],
});

/** The online form while booking is open; otherwise a callback request that starts with the same details. */
export function BookingEntry({ events, whatsapp, ...general }: { menus: BookableMenu[]; rules: BookingRules; events: { slug: string; name: string; minGuests: number }[]; whatsapp: string | null }) {
  const params = useSearchParams();
  const initialMenu = params.get("menu");
  // The kind of event the menu was found under. The owner can set a minimum for each.
  const event = events.find(({ slug }) => slug === params.get("event"));
  const atLeast = <T extends { minGuests: number; maxGuests: number }>(limits: T): T => ({ ...limits, minGuests: Math.min(Math.max(limits.minGuests, event?.minGuests ?? 0), limits.maxGuests) });
  const menus = general.menus.map(atLeast);
  const rules = { ...atLeast(general.rules), event: event && { slug: event.slug, name: event.name } };
  const query = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  const { callbacks, requestCallback } = useContact();
  const { data } = query;
  const { own } = useMenuWishes(OWN_MENU);
  if (query.isPending && !hasFailed(query)) {
    return (
      <LoadingArea label="the booking form">
        <BookingFormSkeleton />
      </LoadingArea>
    );
  }
  // Without a delivery slot nothing can be booked, whatever else is open.
  const isOpen = data?.isOpen && Object.values(data.deliverySlots).some((slots) => slots.length > 0);
  if (isOpen) return <BookingWizard menus={data.takesOwnMenus && own && own.dishes.length + own.others.length > 0 ? [...menus, toMenu(own, menus, rules)] : menus} takesOwnMenus={data.takesOwnMenus} rules={rules} deliverySlots={data.deliverySlots} chargesDelivery={data.chargesDelivery} takesOnionPreference={data.takesOnionPreference} takesMenuRequests={data.takesMenuRequests} today={data.today} initialMenu={initialMenu} />;

  const menuName = menus.find((m) => m.slug === initialMenu)?.name;
  const details = [`Menu: ${menuName ?? ""}`, "Date:", "Meal:", "Guests:", "Address:", "Notes:"].join("\n");
  return (
    <div className="text-lg">
      {!data && (
        <Button variant="secondary" className="mb-4" busy={query.isFetching} onClick={() => void query.refetch()}>
          Retry
        </Button>
      )}
      <p className="mb-4">
        {data ? "Online booking is not open yet." : "Online booking cannot be reached right now."} Tell us these details, and we will tell you whether your date is free.
      </p>
      <ul className="mb-8 list-disc space-y-2 pl-5 marker:text-terracotta">
        <li>Event date and meal</li>
        <li>
          Number of guests ({rules.minGuests} to {rules.maxGuests})
        </li>
        <li>Delivery address</li>
        <li>Anything we should know: less spice, Brahmin food, without onions</li>
      </ul>
      {menuName && (
        <p className="mb-4">
          Menu chosen: <strong className="font-semibold">{menuName}</strong>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {callbacks.enabled && <Button onClick={() => requestCallback("CATERING", details)}>Send a booking enquiry</Button>}
        {whatsapp && (
          <ButtonLink href={whatsappLink(whatsapp, `Hi! I would like to book catering.\n${details}`)} variant="secondary">
            Send details on WhatsApp
          </ButtonLink>
        )}
        {!callbacks.enabled && !whatsapp && <TextLink href="/contact">See how to contact us</TextLink>}
      </div>
    </div>
  );
}
