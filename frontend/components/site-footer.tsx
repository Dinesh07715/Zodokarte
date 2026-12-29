import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ContactRows } from "@/features/contact/contact-buttons";
import { describeHours } from "@/features/contact/hours";
import type { Settings } from "@/features/settings/api";
import { KITCHEN, KITCHEN_LOGO } from "@/lib/brand";
import { phoneNumber } from "@/lib/format";
import { ACCOUNT_LINKS, navLinks, POLICY_LINKS } from "@/lib/navigation";

const linkClass = "inline-block py-1.5 hover:underline";

const Column = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h2 className="mb-2 text-lg">{title}</h2>
    {children}
  </div>
);

const Links = ({ links }: { links: { href: string; label: string }[] }) => (
  <ul>
    {links.map(({ href, label }) => (
      <li key={href}>
        <Link href={href} className={linkClass}>
          {label}
        </Link>
      </li>
    ))}
  </ul>
);

export function SiteFooter({ settings }: { settings: Settings }) {
  const { name, tagline, logoUrl, address, phone, email, instagramUrl, hours } = settings;
  return (
    <footer className="bg-charcoal pt-14 pb-24 text-cream">
      <div className="container-page grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.4fr]">
        <div>
          {!logoUrl && <Image src={KITCHEN_LOGO} alt={`${KITCHEN} logo`} width={128} height={128} className="mb-5 size-32" />}
          <p className="font-display text-2xl">{name}</p>
          <p>by {KITCHEN}</p>
          <p className="mt-2 mb-4 max-w-xs">{tagline}</p>
          <ContactRows />
        </div>
        <Column title="Explore">
          <Links links={[...navLinks(settings), ...ACCOUNT_LINKS]} />
        </Column>
        <Column title="Policies">
          <Links links={POLICY_LINKS} />
        </Column>
        <Column title="Kitchen">
          {address && <address className="py-1.5 not-italic">{address}</address>}
          <ul>
            {phone && <li><a className={linkClass} href={`tel:${phone}`}>{phoneNumber(phone)}</a></li>}
            {email && <li><a className={linkClass} href={`mailto:${email}`}>{email}</a></li>}
            {instagramUrl && <li><a className={linkClass} href={instagramUrl}>Instagram</a></li>}
          </ul>
          {hours && describeHours(hours).map((line) => <p key={line}>{line}</p>)}
        </Column>
      </div>
    </footer>
  );
}
