import Link from "next/link";
import type { ComponentProps } from "react";
import { LinkHint } from "./link-hint";

const styles = {
  primary: "bg-green text-white hover:bg-charcoal",
  secondary: "border border-green text-green hover:bg-green hover:text-white",
  /** For dark green sections. */
  light: "bg-cream text-green hover:bg-white",
};

export type ButtonVariant = keyof typeof styles;

/** A link that looks like a button. Outside addresses open in a new tab. */
export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string; variant?: ButtonVariant }) {
  const classes = `relative inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-6 py-2.5 text-center font-semibold transition-colors ${styles[variant]} ${className}`;
  // The API answers with a redirect, which only the browser itself can follow.
  if (href.startsWith("/api/")) return <a href={href} className={classes} {...props}>{children}</a>;
  if (/^https?:/.test(href)) return <a href={href} target="_blank" rel="noopener" className={classes} {...props}>{children}</a>;
  return (
    <Link href={href} className={classes} {...props}>
      {children}
      <LinkHint />
    </Link>
  );
}
