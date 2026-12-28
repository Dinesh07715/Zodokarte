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

/** Bookings are nine digits from 1, snack orders nine digits from 2; see `newNumber` in the API. Older ones are ZB-… and ZS-…. */
export const isBookingNumber = (reference: string) => /^(1|ZB)/.test(reference);

/** Accepts spaces, small letters and a missing hyphen. */
export function readReference(text: string): string | null {
  const typed = text.replace(/[\s-]/g, "").toUpperCase();
  if (/^[12]\d{8}$/.test(typed)) return typed;
  const older = /^(Z[BS])([2-9A-HJ-NP-Z]{8})$/.exec(typed);
  return older && `${older[1]}-${older[2]}`;
}

export const detailsPath = (reference: string) => `${isBookingNumber(reference) ? "/my-bookings" : "/my-orders"}/${reference}`;
export const adminPath = (reference: string) => `/admin/${isBookingNumber(reference) ? "bookings" : "orders"}/${reference}`;
