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
