"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { ContactRows } from "@/features/contact/contact-buttons";
import { ACCOUNT_LINKS, type NavLinks } from "@/lib/navigation";

const isCurrent = (pathname: string, href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/**
 * On pages such as one booking, the address is unknown while the shared shell is
 * prerendered. The shell then shows the same links with none marked as current.
 */
function withPathname(Nav: ComponentType<{ pathname: string; links: NavLinks }>) {
  const Current = ({ links }: { links: NavLinks }) => <Nav pathname={usePathname()} links={links} />;
  return function NavWithPathname({ links }: { links: NavLinks }) {
    return (
      <Suspense fallback={<Nav pathname="" links={links} />}>
        <Current links={links} />
      </Suspense>
    );
  };
}

export const DesktopNav = withPathname(DesktopLinks);
export const MobileNav = withPathname(MobileMenu);

function DesktopLinks({ pathname, links }: { pathname: string; links: NavLinks }) {
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex gap-3 whitespace-nowrap xl:gap-4">
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isCurrent(pathname, href) ? "page" : undefined}
              className="block border-b-2 border-transparent py-2 hover:text-terracotta aria-[current=page]:border-terracotta aria-[current=page]:font-semibold"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function MobileMenu({ pathname, links }: { pathname: string; links: NavLinks }) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      button.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  return (
    <div className="lg:hidden">
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-controls="mobile-nav"
        aria-label={isOpen ? "Close menu" : "Open menu"}
        onClick={() => setIsOpen(!isOpen)}
        className="grid size-12 place-items-center rounded-md text-green hover:bg-sand"
      >
        {isOpen ? <X aria-hidden /> : <Menu aria-hidden />}
      </button>
      <nav id="mobile-nav" aria-label="Main" hidden={!isOpen} className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain border-b border-line bg-cream shadow-lg">
        <ul className="container-page py-3">
          {[...links, ...ACCOUNT_LINKS].map(({ href, label }) => (
            <li key={href} className="border-b border-line last:border-0">
              <Link
                href={href}
                onClick={() => setIsOpen(false)}
                aria-current={isCurrent(pathname, href) ? "page" : undefined}
                className="block py-3.5 text-lg aria-[current=page]:font-semibold aria-[current=page]:text-terracotta"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="bg-sand">
          <div className="container-page py-3">
            <ContactRows onChoose={() => setIsOpen(false)} />
          </div>
        </div>
      </nav>
    </div>
  );
}
