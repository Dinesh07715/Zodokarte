import { Briefcase, Cake, Flame, Heart, House, PartyPopper, UsersRound, type LucideIcon } from "lucide-react";
import type { StaticImageData } from "next/image";
import type { SavedEvent } from "@/features/settings/schemas";
import birthday from "./event-photos/birthday.jpg";
import family from "./event-photos/family.jpg";
import housewarming from "./event-photos/housewarming.jpg";
import office from "./event-photos/office.jpg";
import puja from "./event-photos/puja.jpg";
import wedding from "./event-photos/wedding.jpg";

export interface CateredEvent {
  slug: string;
  name: string;
  text: string;
  icon: LucideIcon;
  /** An example. Events that the owner adds have none. */
  photo?: StaticImageData;
  /** What the photo shows. */
  alt: string;
  /** The menus that suit it, best first. The owner adds others by giving a menu a category of the same name. */
  menus: string[];
  /** The owner's own minimum for this kind of event, beside that of each menu. */
  minGuests?: number | null;
  isActive?: boolean;
  /** One of those below that the owner does not want to see again. */
  isDeleted?: boolean;
}

export const EVENTS: CateredEvent[] = [
  {
    slug: "weddings",
    name: "Weddings",
    text: "Our fullest spreads, with biryani, paneer and sweets.",
    icon: Heart,
    photo: wedding,
    alt: "A wedding stage of mirrors and flowers, outdoors",
    menus: ["grand-wedding-spread", "biryani-celebration", "chintapandu-pulihara-platter", "festive-veg-spread"],
  },
  {
    slug: "office-lunches",
    name: "Office lunches",
    text: "Simple, satisfying plates for meetings and team lunches.",
    icon: Briefcase,
    photo: office,
    alt: "An Indian buffet",
    menus: ["everyday-veg-meal", "classic-andhra-thali", "bagara-special"],
  },
  {
    slug: "birthday-parties",
    name: "Birthday parties",
    text: "Biryani, bajji and sweets that guests of every age enjoy.",
    icon: Cake,
    photo: birthday,
    alt: "A cake with candles that spell Happy Birthday",
    menus: ["biryani-celebration", "bagara-special", "festive-veg-spread"],
  },
  {
    slug: "family-gatherings",
    name: "Family gatherings",
    text: "Home-style thalis for reunions, anniversaries and small get-togethers.",
    icon: UsersRound,
    photo: family,
    alt: "An Andhra meal on a banana leaf",
    menus: ["classic-andhra-thali", "bagara-special", "everyday-veg-meal", "festive-veg-spread"],
  },
  {
    slug: "pujas-and-festivals",
    name: "Pujas and festivals",
    text: "Traditional vegetarian food with pulihara and sweets.",
    icon: Flame,
    photo: puja,
    alt: "Plates of laddus, fruit and puris for a puja",
    menus: ["pulihara-feast", "chintapandu-pulihara-platter", "bagara-special"],
  },
  {
    slug: "housewarmings",
    name: "Housewarmings",
    text: "Two rices, curries and a sweet to welcome guests to a new home.",
    icon: House,
    photo: housewarming,
    alt: "A colourful rangoli",
    menus: ["festive-veg-spread", "pulihara-feast", "grand-wedding-spread"],
  },
];

/** A menu whose category is called like the event belongs to it without being ticked. */
export const suitsByCategory = ({ slug, name }: CateredEvent, category: string | null | undefined) => !!category && [slug, slugOf(name)].includes(slugOf(category));

/** The card for a menu of one's own. The owner's photo for it is kept under this key. */
export const OWN_MENU_CARD = { key: "make-your-own", name: "Make your own menu" };

/** The owner's photograph, or else the example. null: there is neither. */
export const eventPhoto = ({ slug, photo, alt }: CateredEvent, own: Record<string, string>) => (own[slug] ? { src: own[slug], alt: "" } : photo ? { src: photo, alt } : null);

/** The kinds the website knows, as the owner has changed them, then those the owner has added. */
export function allEvents(saved: SavedEvent[]): CateredEvent[] {
  const changed = new Map(saved.map((event) => [event.slug, event]));
  const known = EVENTS.map((event) => ({ ...event, ...changed.get(event.slug) }));
  const added = saved.filter(({ slug }) => !EVENTS.some((event) => event.slug === slug)).map((event) => ({ ...event, icon: PartyPopper, alt: "" }));
  return [...known, ...added];
}

/** For addresses, and to match a menu category with an event of the same name. */
export const slugOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "menus";
