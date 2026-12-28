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

/** The online form while booking is open; otherwise a callback request that starts with the same details. */
export function BookingEntry({ menus, rules, whatsapp }: { menus: BookableMenu[]; rules: BookingRules; whatsapp: string | null }) {
  const initialMenu = useSearchParams().get("menu");
  const query = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  const { callbacks, requestCallback } = useContact();
  const { data } = query;
  if (query.isPending && !hasFailed(query)) {
    return (
      <LoadingArea label="the booking form">
        <BookingFormSkeleton />
      </LoadingArea>
    );
  }
  // Without a delivery slot nothing can be booked, whatever else is open.
  const isOpen = data?.isOpen && Object.values(data.deliverySlots).some((slots) => slots.length > 0);
  if (isOpen) return <BookingWizard menus={menus} rules={rules} deliverySlots={data.deliverySlots} chargesDelivery={data.chargesDelivery} takesOnionPreference={data.takesOnionPreference} takesMenuRequests={data.takesMenuRequests} today={data.today} initialMenu={initialMenu} />;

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
        <li>Anything we should know: less spice, Jain food</li>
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
