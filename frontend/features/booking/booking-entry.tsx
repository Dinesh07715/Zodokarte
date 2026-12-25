"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { ButtonLink } from "@/components/button-link";
import { Loading } from "@/components/form";
import { TextLink } from "@/components/section";
import { request } from "@/lib/browser-api";
import { whatsappLink } from "@/lib/format";
import { bookingWindow } from "./api";
import { BookingWizard, type BookableMenu, type BookingRules } from "./booking-wizard";

/** The online form while booking is open; otherwise the same details by WhatsApp. */
export function BookingEntry({ menus, rules, whatsapp }: { menus: BookableMenu[]; rules: BookingRules; whatsapp: string | null }) {
  const initialMenu = useSearchParams().get("menu");
  const { data, isPending } = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  if (isPending) return <Loading />;
  if (data?.isOpen) return <BookingWizard menus={menus} rules={rules} today={data.today} initialMenu={initialMenu} />;

  const menuName = menus.find((m) => m.slug === initialMenu)?.name;
  const message = ["Hi! I would like to book catering.", `Menu: ${menuName ?? ""}`, "Date:", "Lunch or dinner:", "Guests:", "Address:", "Notes:"].join("\n");
  return (
    <div className="text-lg">
      <p className="mb-4">
        {data ? "Online booking is not open yet." : "Online booking cannot be reached right now."} {whatsapp ? "Send us these details on WhatsApp, and we will tell you whether your date is free." : "Please contact us to book."}
      </p>
      <ul className="mb-8 list-disc space-y-2 pl-5 marker:text-terracotta">
        <li>Event date, and lunch or dinner</li>
        <li>
          Number of guests ({rules.minGuests} to {rules.maxGuests})
        </li>
        <li>Delivery address</li>
        <li>Anything we should know: less spice, Jain food, lift access, parking</li>
      </ul>
      {menuName && (
        <p className="mb-4">
          Menu chosen: <strong className="font-semibold">{menuName}</strong>
        </p>
      )}
      {whatsapp ? <ButtonLink href={whatsappLink(whatsapp, message)}>Send details on WhatsApp</ButtonLink> : <TextLink href="/contact">See how to contact us</TextLink>}
    </div>
  );
}
