import { UserRound } from "lucide-react";
import Link from "next/link";
import { CartLink } from "@/features/cart/cart-link";
import { ButtonLink } from "./button-link";
import { DesktopNav, MobileNav } from "./site-nav";

export function SiteHeader({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-cream">
      <div className="container-page flex h-18 items-center justify-between gap-2 sm:gap-4">
        <Link href="/" className="leading-none">
          <span className="block font-display text-2xl text-green">{name}</span>
          <span className="mt-1 hidden text-sm whitespace-nowrap text-muted sm:block lg:hidden xl:block">Andhra vegetarian kitchen</span>
        </Link>
        <DesktopNav />
        <div className="flex items-center gap-1 sm:gap-2">
          <CartLink />
          <Link href="/my-bookings" aria-label="My account" title="My account" className="hidden size-12 place-items-center rounded-md text-green hover:bg-sand lg:grid">
            <UserRound aria-hidden />
          </Link>
          {/* Phones have room for the first word only, and the narrowest for none. */}
          <ButtonLink href="/catering/book" aria-label="Book an Event" className="whitespace-nowrap max-sm:px-4 max-[22.5rem]:hidden">
            <span>
              Book<span className="max-[27rem]:hidden"> an Event</span>
            </span>
          </ButtonLink>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
