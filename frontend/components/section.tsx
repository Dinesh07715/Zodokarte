import Link from "next/link";
import type { ReactNode } from "react";

const tones = { cream: "", sand: "bg-sand", green: "bg-green text-cream" };

export function Section({
  title,
  intro,
  link,
  tone = "cream",
  children,
}: {
  title: string;
  intro?: ReactNode;
  link?: { href: string; label: string };
  tone?: keyof typeof tones;
  children?: ReactNode;
}) {
  return (
    <section className={`py-16 sm:py-20 ${tones[tone]}`}>
      <div className="container-page">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div className="max-w-2xl">
            <h2 className={`text-3xl sm:text-4xl ${tone === "green" ? "" : "text-green"}`}>{title}</h2>
            {intro && <p className={`mt-3 text-lg ${tone === "green" ? "" : "text-muted"}`}>{intro}</p>}
          </div>
          {link && <TextLink href={link.href}>{link.label}</TextLink>}
        </div>
        {children}
      </div>
    </section>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  const className = "inline-block py-1 font-semibold underline decoration-spice decoration-2 underline-offset-4 hover:decoration-current";
  if (/^(https?|tel|mailto):/.test(href)) return <a href={href} className={className}>{children}</a>;
  return <Link href={href} className={className}>{children}</Link>;
}

/** Title block of an inner page. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="container-page pt-12 pb-10 sm:pt-16">
      <h1 className="max-w-3xl text-4xl text-green sm:text-5xl">{title}</h1>
      {children && <div className="mt-4 max-w-2xl text-lg text-muted">{children}</div>}
    </header>
  );
}
