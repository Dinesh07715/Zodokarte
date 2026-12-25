"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ErrorNotice, Loading } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { SignOutButton } from "@/features/auth/login-page";

const LINKS = [
  { href: "/admin/bookings", label: "Bookings", ownerOnly: false },
  { href: "/admin/availability", label: "Dates", ownerOnly: false },
  { href: "/admin/orders", label: "Snack orders", ownerOnly: false },
  { href: "/admin/payments", label: "Payments", ownerOnly: false },
  { href: "/admin/callbacks", label: "Callbacks", ownerOnly: false },
  { href: "/admin/messages", label: "Messages", ownerOnly: false },
  { href: "/admin/products", label: "Products", ownerOnly: false },
  { href: "/admin/delivery", label: "Delivery", ownerOnly: true },
  { href: "/admin/settings", label: "Settings", ownerOnly: true },
  { href: "/admin/menus", label: "Menu changes", ownerOnly: true },
];

/** Sends everyone but staff to the staff sign-in. The API enforces every permission itself. */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const user = session.data?.user;
  const isStaff = !!user && user.role !== "CUSTOMER";
  const mustSignIn = !!session.data && !isStaff;
  useEffect(() => {
    if (mustSignIn) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [mustSignIn, pathname, router]);

  if (!isStaff) return <div className="container-page py-16">{session.error ? <ErrorNotice error={session.error} /> : <Loading />}</div>;
  const isOwner = user.role !== "STAFF";
  return (
    <div data-staff-area className="container-page py-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <nav aria-label="Admin">
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {LINKS.filter((link) => isOwner || !link.ownerOnly).map(({ href, label }) => (
              <li key={href}>
                <Link href={href} aria-current={pathname.startsWith(href) ? "page" : undefined} className="block py-2 hover:text-terracotta aria-[current=page]:font-semibold aria-[current=page]:text-terracotta">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-muted">{user.email}</span>
          <SignOutButton to="/admin/login" />
        </div>
      </div>
      {children}
    </div>
  );
}

export const AdminTitle = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="mb-8">
    <h1 className="text-3xl text-green sm:text-4xl">{title}</h1>
    {children && <div className="mt-2 max-w-2xl text-lg text-muted">{children}</div>}
  </header>
);

export const PendingBadge = () => <span className="inline-block rounded-sm bg-spice px-2 py-0.5 text-sm font-semibold text-charcoal">Pending configuration</span>;
