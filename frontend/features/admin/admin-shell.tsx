"use client";

import { Bell, CircleUser, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSession } from "@/features/auth/api";
import { SignOutButton } from "@/features/auth/login-page";
import { useAttention, type Attention } from "./api";
import { LoadingArea, LoadState } from "@/components/loading";

type Role = "STAFF" | "ADMIN" | "SUPER_ADMIN";
interface Tab {
  href: string;
  label: string;
  /** Who sees it. Default: everyone. The API decides who may use it. */
  for?: Role[];
  waiting?: keyof Attention;
  /** Further addresses that belong to it. */
  also?: string[];
}
/** One line of the sidebar. Everything that belongs to it is in tabs on the page. */
interface Item {
  label: string;
  tabs: Tab[];
}
const OWNERS: Role[] = ["ADMIN", "SUPER_ADMIN"];

const ITEMS: Item[] = [
  {
    label: "Dashboard",
    tabs: [
      { href: "/admin/dashboard", label: "Overview" },
      { href: "/admin/payments", label: "Payments" },
      { href: "/admin/reports", label: "Reports", for: OWNERS },
    ],
  },
  {
    label: "Catering",
    tabs: [
      { href: "/admin/bookings", label: "Bookings", waiting: "bookings" },
      { href: "/admin/availability", label: "Dates" },
      { href: "/admin/menus", label: "Menus", for: OWNERS, also: ["/admin/categories"] },
      { href: "/admin/events", label: "Events", for: OWNERS },
      { href: "/admin/dishes", label: "Products", for: OWNERS },
      { href: "/admin/daily-menu", label: "Daily menu" },
    ],
  },
  {
    label: "Snacks",
    tabs: [
      { href: "/admin/orders", label: "Snack orders", waiting: "orders" },
      { href: "/admin/products", label: "Products", waiting: "soldOut" },
      { href: "/admin/products/new", label: "Add product", for: OWNERS },
      { href: "/admin/snack-categories", label: "Categories", for: OWNERS },
    ],
  },
  {
    label: "Customers",
    tabs: [
      { href: "/admin/customers", label: "Customers" },
      { href: "/admin/callbacks", label: "Callbacks", waiting: "callbacks" },
      { href: "/admin/messages", label: "Messages", waiting: "failedMessages" },
    ],
  },
  { label: "Offers", tabs: [{ href: "/admin/offers", label: "Offers", for: OWNERS }] },
  { label: "Reviews", tabs: [{ href: "/admin/reviews", label: "Reviews", for: OWNERS }] },
  {
    label: "Settings",
    tabs: [
      { href: "/admin/settings", label: "General", for: OWNERS },
      { href: "/admin/delivery", label: "Delivery", for: OWNERS },
    ],
  },
  { label: "Staff", tabs: [{ href: "/admin/staff", label: "Staff", for: ["SUPER_ADMIN"] }] },
];

/** What this person may see, without lines that would lead nowhere. */
const itemsFor = (role: Role) => ITEMS.map((item) => ({ ...item, tabs: item.tabs.filter((tab) => !tab.for || tab.for.includes(role)) })).filter(({ tabs }) => tabs.length > 0);

/** The tab of an address: "/admin/products/new" is not one of "/admin/products". */
function tabAt(pathname: string): Tab | undefined {
  const fits = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const length = (tab: Tab) => Math.max(0, ...[tab.href, ...(tab.also ?? [])].filter(fits).map((href) => href.length));
  const best = ITEMS.flatMap(({ tabs }) => tabs).reduce((a, b) => (length(b) > length(a) ? b : a));
  return length(best) > 0 ? best : undefined;
}

const Waiting = ({ n }: { n: number }) =>
  n > 0 && (
    <span className="min-w-6 rounded-full bg-spice px-1.5 text-center text-sm font-semibold text-charcoal">
      {n}
      <span className="sr-only"> waiting</span>
    </span>
  );

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** What waits for staff, in the order it should be done. */
export const waitingWork = (a: Attention) =>
  [
    { n: a.callbacks, href: "/admin/callbacks", text: count(a.callbacks, "customer to call back", "customers to call back") },
    { n: a.orders, href: "/admin/orders", text: count(a.orders, "snack order to accept", "snack orders to accept") },
    { n: a.bookings, href: "/admin/bookings", text: count(a.bookings, "booking request to answer", "booking requests to answer") },
    { n: a.failedMessages, href: "/admin/messages", text: count(a.failedMessages, "message that could not be sent", "messages that could not be sent") },
    { n: a.soldOut, href: "/admin/products", text: count(a.soldOut, "snack pack sold out", "snack packs sold out") },
  ].filter((work) => work.n > 0);

/** Sends everyone but staff to the staff sign-in. The API enforces every permission itself. */
export function AdminShell({ name, children }: { name: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const user = session.data?.user;
  const isStaff = !!user && user.role !== "CUSTOMER";
  const mustSignIn = !!session.data && !isStaff;
  useEffect(() => {
    if (mustSignIn) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [mustSignIn, pathname, router]);

  if (!isStaff) {
    return (
      <EmptyFrame name={name}>
        {session.error ? <LoadState query={session} label="your account" /> : <LoadingArea label={mustSignIn ? "the sign-in page" : "your account"} />}
      </EmptyFrame>
    );
  }
  return (
    <Frame name={name} role={user.role as Role} email={user.email}>
      {children}
    </Frame>
  );
}

/** The same frame before we know who is looking, without anything to use. */
export const EmptyFrame = ({ name, children }: { name: string; children?: ReactNode }) => (
  <div className="grow lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
    <div aria-hidden className="bg-green px-3 py-5 text-white max-lg:hidden lg:sticky lg:top-0 lg:h-dvh">
      <p className="mb-6 px-3 font-display text-2xl">{name}</p>
      <div className="space-y-5 px-3 opacity-20">
        {["w-24", "w-20", "w-16", "w-28", "w-20", "w-20", "w-12"].map((width, i) => (
          <span key={i} className={`block h-3.5 rounded-sm bg-cream ${width}`} />
        ))}
      </div>
    </div>
    <div className="flex min-w-0 flex-col">
      <div aria-hidden className="sticky top-0 z-20 flex h-18 items-center gap-4 border-b border-line bg-cream px-3 sm:px-8">
        <span className="h-11 w-full max-w-md rounded-md border border-line bg-white" />
        <span className="ml-auto size-8 shrink-0 rounded-full bg-line" />
      </div>
      <main id="main" className="w-full max-w-6xl grow px-5 py-8 sm:px-8">
        {children}
      </main>
    </div>
  </div>
);

const iconButton = "relative grid size-12 place-items-center rounded-md text-green hover:bg-sand";

function Frame({ name, role, email, children }: { name: string; role: Role; email: string | null; children: ReactNode }) {
  const pathname = usePathname();
  const attention = useAttention();
  const waiting = attention.data;
  const [isNavOpen, setIsNavOpen] = useState(false);
  const items = itemsFor(role);
  const here = tabAt(pathname);
  const section = items.find(({ tabs }) => tabs.some(({ href }) => href === here?.href));
  const waitingAt = (tab: Tab) => (tab.waiting && waiting ? waiting[tab.waiting] : 0);
  return (
    <div className="grow lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav
        id="admin-nav"
        aria-label="Admin"
        className={`bg-green text-white max-lg:fixed max-lg:inset-x-0 max-lg:top-18 max-lg:bottom-0 max-lg:z-20 lg:sticky lg:top-0 lg:h-dvh ${isNavOpen ? "" : "max-lg:hidden"} overflow-y-auto px-3 py-5 [&_:focus-visible]:outline-white`}
      >
        <p className="mb-4 px-3 font-display text-2xl max-lg:hidden">{name}</p>
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.tabs[0]!.href}
                onClick={() => setIsNavOpen(false)}
                aria-current={item === section ? "page" : undefined}
                className="flex items-center justify-between rounded-md px-3 py-3 text-lg hover:bg-charcoal aria-[current=page]:bg-cream aria-[current=page]:font-semibold aria-[current=page]:text-green lg:py-2"
              >
                {item.label}
                <Waiting n={item.tabs.reduce((sum, tab) => sum + waitingAt(tab), 0)} />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-18 items-center gap-1 border-b border-line bg-cream px-3 sm:px-8">
          <button type="button" aria-expanded={isNavOpen} aria-controls="admin-nav" aria-label={isNavOpen ? "Close menu" : "Open menu"} onClick={() => setIsNavOpen(!isNavOpen)} className={`${iconButton} lg:hidden`}>
            {isNavOpen ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
          <SearchBox />
          <Popover label={waiting && waitingWork(waiting).length > 0 ? "Notifications, some waiting" : "Notifications"} icon={<Bell aria-hidden />} hasNews={!!waiting && waitingWork(waiting).length > 0}>
            {(close) => (
              <>
                <h2 className="mb-2 text-xl text-green">Waiting for you</h2>
                <LoadState query={attention} label="what is waiting" />
                {waiting && <WaitingList waiting={waiting} onChoose={close} />}
              </>
            )}
          </Popover>
          <Popover label="My account" icon={<CircleUser aria-hidden />}>
            {(close) => (
              <div className="space-y-3">
                <p className="break-words">
                  {email}
                  <span className="block text-muted">{ROLE_NAMES[role]}</span>
                </p>
                <Link href="/admin/profile" onClick={close} className="block py-1 font-semibold text-green underline underline-offset-4">
                  Change my password
                </Link>
                {/* A page of its own, so that it is never an older copy from this tab. */}
                <a href="/" target="_blank" className="block py-1 font-semibold text-green underline underline-offset-4">
                  Open the website
                </a>
                <SignOutButton to="/admin/login" />
              </div>
            )}
          </Popover>
        </header>
        <main id="main" className="w-full max-w-6xl grow px-5 py-8 sm:px-8">
          {section && section.tabs.length > 1 && (
            <nav aria-label={`${section.label} pages`} className="mb-8 flex flex-wrap gap-x-2 border-b border-line">
              {section.tabs.map((tab) => (
                <Link key={tab.href} href={tab.href} aria-current={tab.href === here?.href ? "page" : undefined} className="-mb-px flex min-h-12 items-center gap-2 border-b-2 border-transparent px-3 font-medium hover:text-terracotta aria-[current=page]:border-terracotta aria-[current=page]:font-semibold aria-[current=page]:text-green">
                  {tab.label}
                  <Waiting n={waitingAt(tab)} />
                </Link>
              ))}
            </nav>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

export const ROLE_NAMES: Record<Role, string> = { STAFF: "Staff", ADMIN: "Admin", SUPER_ADMIN: "Super admin" };

export function WaitingList({ waiting, onChoose }: { waiting: Attention; onChoose?: () => void }) {
  const work = waitingWork(waiting);
  if (work.length === 0) return <p>Nothing is waiting.</p>;
  return (
    <ul className="divide-y divide-line">
      {work.map(({ href, text }) => (
        <li key={href}>
          <Link href={href} onClick={onChoose} className="block py-3 font-medium hover:text-terracotta hover:underline">
            {text}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SearchBox() {
  const router = useRouter();
  return (
    <form
      role="search"
      className="mr-auto flex w-full max-w-md items-center"
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("q")).trim();
        if (text) router.push(`/admin/search?q=${encodeURIComponent(text)}`);
      }}
    >
      <input name="q" type="search" required minLength={2} aria-label="Search bookings, orders and customers" placeholder="Number, name or phone" className="h-11 w-full min-w-0 rounded-l-md border border-muted bg-white px-3" />
      <button type="submit" aria-label="Search" className="grid h-11 w-12 shrink-0 place-items-center rounded-r-md bg-green text-white hover:bg-charcoal">
        <Search aria-hidden size={20} />
      </button>
    </form>
  );
}

function Popover({ label, icon, hasNews, children }: { label: string; icon: ReactNode; hasNews?: boolean; children: (close: () => void) => ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      button.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen]);
  return (
    <div ref={root} className="relative">
      <button ref={button} type="button" aria-expanded={isOpen} aria-label={label} title={label} onClick={() => setIsOpen(!isOpen)} className={iconButton}>
        {icon}
        {hasNews && <span aria-hidden className="absolute top-2.5 right-2.5 size-3 rounded-full border-2 border-cream bg-terracotta" />}
      </button>
      {isOpen && <div className="absolute top-full right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-white p-5 shadow-lg">{children(() => setIsOpen(false))}</div>}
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
