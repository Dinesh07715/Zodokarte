import { UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CartLink } from "@/features/cart/cart-link";
import { ContactMenu } from "@/features/contact/contact-buttons";
import { KITCHEN, KITCHEN_LOGO } from "@/lib/brand";
import { ButtonLink } from "./button-link";
import type { NavLinks } from "@/lib/navigation";
import { DesktopNav, MobileNav } from "./site-nav";

export function SiteHeader({ name, logoUrl, links }: { name: string; logoUrl: string | null; links: NavLinks }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-cream">
      <div className="container-page flex h-18 items-center justify-between gap-2 max-[24.3rem]:gap-1 sm:gap-4 lg:gap-3">
        <Link href="/" aria-label={`${name} by ${KITCHEN}`} className="leading-none">
          {logoUrl ? (
            <span className="relative block h-14 w-36">
              <Image src={logoUrl} alt={name} fill sizes="144px" preload className="object-contain object-left" />
            </span>
          ) : (
            <>
              <span className="block font-display text-xl text-green max-[24.3rem]:text-lg sm:text-2xl lg:text-xl">{name}</span>
              <span className="mt-1 hidden text-sm whitespace-nowrap text-muted sm:block lg:hidden">by {KITCHEN}</span>
            </>
          )}
        </Link>
        <DesktopNav links={links} />
        <div className="flex items-center gap-1 sm:gap-2 lg:gap-0 xl:gap-1">
          <CartLink />
          <ContactMenu />
          <Link href="/my-bookings" aria-label="My account" title="My account" className="mr-2 hidden size-12 place-items-center rounded-md text-green hover:bg-sand lg:grid">
            <UserRound aria-hidden />
          </Link>
          {/* Phones and small laptops have room for the first word only, and the narrowest phones for none. */}
          <ButtonLink href="/catering/book" aria-label="Book an Event" className="whitespace-nowrap max-sm:px-4 max-[24.3rem]:px-3 lg:max-xl:px-4 max-[22.5rem]:hidden">
            <span>
              Book<span className="max-[30rem]:hidden lg:max-xl:hidden"> an Event</span>
            </span>
          </ButtonLink>
          <MobileNav links={links} />
          {!logoUrl && <Image src={KITCHEN_LOGO} alt={`${KITCHEN} logo`} width={64} height={64} preload className="size-14 shrink-0 max-[24.3rem]:size-12 sm:size-16 lg:ml-2" />}
        </div>
      </div>
    </header>
  );
}
