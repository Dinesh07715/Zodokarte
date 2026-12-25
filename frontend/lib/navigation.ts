export const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/catering", label: "Catering" },
  { href: "/snacks", label: "Snacks" },
  { href: "/today-menu", label: "Today's Menu" },
  { href: "/track", label: "Track Order" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
];

export const ACCOUNT_LINKS = [
  { href: "/my-bookings", label: "My Bookings" },
  { href: "/my-orders", label: "My Orders" },
  { href: "/profile", label: "Profile" },
];

export const POLICY_LINKS = [
  { href: "/privacy-policy", label: "Privacy policy" },
  { href: "/terms", label: "Terms" },
  { href: "/refund-policy", label: "Refund policy" },
];

/** Bookings are numbered ZB-…, snack orders ZS-…; see `newReference` in the API. Accepts small letters and a missing hyphen. */
export function readReference(text: string): string | null {
  const match = /^Z([BS])-?([2-9A-HJ-NP-Z]{8})$/.exec(text.replace(/\s/g, "").toUpperCase());
  return match && `Z${match[1]}-${match[2]}`;
}

export const detailsPath = (reference: string) => `${reference.startsWith("ZB") ? "/my-bookings" : "/my-orders"}/${reference}`;
