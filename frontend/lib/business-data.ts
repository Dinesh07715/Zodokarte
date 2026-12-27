import type { Menu } from "@/features/catering/api";
import type { Settings } from "@/features/settings/api";
import { KITCHEN, KITCHEN_LOGO, SITE_NAME } from "./brand";
import { env } from "./env";

/**
 * Structured data for search engines (schema.org). Only what the owner has entered, or what the page itself says:
 * a detail that is missing in Admin, Settings is left out, never filled in.
 */
const site = env.NEXT_PUBLIC_SITE_URL;
const BUSINESS = { "@id": `${site}/#business` };

export const businessData = (s: Settings) => ({
  "@type": "FoodEstablishment",
  ...BUSINESS,
  name: s.name,
  alternateName: KITCHEN,
  description: s.tagline,
  url: site,
  hasMenu: `${site}/catering`,
  servesCuisine: ["Andhra", "South Indian", "Vegetarian"],
  ...(s.phone && { telephone: s.phone }),
  ...(s.email && { email: s.email }),
  ...(s.address && { address: postalAddress(s.address) }),
  ...(s.instagramUrl && { sameAs: [s.instagramUrl] }),
  logo: s.logoUrl ?? `${site}${KITCHEN_LOGO}`,
  ...(s.heroImage && { image: s.heroImage.url }),
});

/** Tells search engines what to call the website. */
export const websiteData = (s: Settings) => ({ "@type": "WebSite", "@id": `${site}/#website`, name: s.name, alternateName: SITE_NAME, url: `${site}/`, inLanguage: "en-IN", publisher: BUSINESS });

/** The address is one line of text. City, state and PIN code are taken from it only if they are in it. */
function postalAddress(address: string) {
  const find = (pattern: RegExp) => pattern.exec(address)?.[0];
  const parts = { addressLocality: find(/\bHyderabad\b/i), addressRegion: find(/\bTelangana\b/i), postalCode: find(/\b[1-9]\d{5}\b/) };
  const street = Object.values(parts).reduce<string>((rest, part) => (part ? rest.replace(part, "") : rest), address);
  return {
    "@type": "PostalAddress",
    streetAddress: street.split(",").map((s) => s.trim()).filter(Boolean).join(", "),
    ...Object.fromEntries(Object.entries(parts).filter(([, value]) => value)),
    addressCountry: "IN",
  };
}

const menuPath = (menu: Menu) => `${site}/catering/${menu.slug}`;

/** One catering menu, with its price per person and the number of guests it is for. */
export const menuData = (menu: Menu, s: Settings) => ({
  "@type": "Service",
  "@id": `${menuPath(menu)}#service`,
  serviceType: "Vegetarian catering",
  name: menu.name,
  ...(menu.description && { description: menu.description }),
  ...(menu.image && { image: menu.image.url }),
  url: menuPath(menu),
  provider: { "@type": "FoodEstablishment", ...BUSINESS, name: s.name, url: site },
  offers: {
    "@type": "Offer",
    url: menuPath(menu),
    priceCurrency: "INR",
    price: menu.pricePerPerson,
    priceSpecification: { "@type": "UnitPriceSpecification", price: menu.pricePerPerson, priceCurrency: "INR", unitText: "person" },
    eligibleQuantity: { "@type": "QuantitativeValue", minValue: menu.minGuests, maxValue: menu.maxGuests, unitText: "guests" },
  },
});

/** The list of menus: names and addresses only, as each menu describes itself on its own page. */
export const menuListData = (menus: Menu[]) => ({
  "@type": "ItemList",
  name: "Catering menus",
  itemListElement: menus.map((menu, i) => ({ "@type": "ListItem", position: i + 1, name: menu.name, url: menuPath(menu) })),
});
