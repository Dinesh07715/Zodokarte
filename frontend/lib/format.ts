/** "149.00" → "₹149"; paise appear only when there are some. */
export function rupees(amount: string | number): string {
  const value = Number(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

/** "2026-12-25" → "Friday, 25 December 2026". A calendar day has no time zone, hence UTC. */
export function longDate(day: string): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: "UTC" }).format(new Date(day));
}

/** "+919876543210" → "+91 98765 43210" */
export function phoneNumber(e164: string): string {
  return e164.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
}

export function whatsappLink(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

interface MapAddress {
  addressLine: string;
  city: string;
  state?: string;
  pincode: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
}

/** Opens an address in Google Maps, at the exact place or pin if the customer chose one. */
export function mapLink({ addressLine, city, state, pincode, placeId, latitude, longitude }: MapAddress): string {
  const place = latitude !== undefined && longitude !== undefined ? `${latitude},${longitude}` : [addressLine, city, state, pincode].filter(Boolean).join(", ");
  const query = new URLSearchParams({ api: "1", query: place, ...(placeId && { query_place_id: placeId }) });
  return `https://www.google.com/maps/search/?${query}`;
}

/** Times are always the kitchen's, wherever the reader is. */
const inKitchen = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "Asia/Kolkata" });

/** The kitchen's calendar day, some days from now, as YYYY-MM-DD. */
export const kitchenDay = (daysAhead = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() + daysAhead * 86_400_000);

/** "2026-12-25T05:30:00Z" → "11:00 am" */
export const clockTime = (iso: string) => inKitchen({ timeStyle: "short" }).format(new Date(iso));

/** "2026-12-25T05:30:00Z" → "25 Dec 2026, 11:00 am" */
export const dateTime = (iso: string) => inKitchen({ dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** "2026-12-25" → "Fri, 25 Dec" */
export const shortDate = (day: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day));

/** "2026-12" → "December 2026" */
export const monthName = (month: string) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01`));

/** Moves "2026-12" by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
}
