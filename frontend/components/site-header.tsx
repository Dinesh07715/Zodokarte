import { UserRound } from "lucide-react";
import Link from "next/link";
import { ACCOUNT_LINK } from "@/lib/navigation";
import { ButtonLink } from "./button-link";
import { DesktopNav, MobileNav } from "./site-nav";

export function SiteHeader({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-cream">
      <div className="container-page flex h-18 items-center justify-between gap-4">
        <Link href="/" className="leading-none">
          <span className="block font-display text-2xl text-green">{name}</span>
          <span className="mt-1 hidden text-sm text-muted sm:block">Andhra vegetarian kitchen</span>
        </Link>
        <DesktopNav />
        <div className="flex items-center gap-2">
          <Link href={ACCOUNT_LINK.href} aria-label={ACCOUNT_LINK.label} title={ACCOUNT_LINK.label} className="hidden size-12 place-items-center rounded-md text-green hover:bg-sand lg:grid">
            <UserRound aria-hidden />
          </Link>
          <ButtonLink href="/catering/book" className="px-4 whitespace-nowrap sm:px-6">
            Book an Event
          </ButtonLink>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
