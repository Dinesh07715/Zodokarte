import { z } from 'zod';
import { MEALS } from '../common/meals.js';

interface Definition<T extends z.ZodType> {
  schema: T;
  default: z.output<T>;
  /** Returned by the unauthenticated settings endpoint. */
  isPublic: boolean;
}

const define = <T extends z.ZodType>(isPublic: boolean, schema: T, value: z.output<T>): Definition<T> => ({
  schema,
  default: value,
  isPublic,
});

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const text = z.string().trim().min(1).max(500);
const clock = z.iso.time({ precision: -1 });
const window = z.object({ start: clock, end: clock }).refine((w) => w.start < w.end, 'must end after it starts');
/** Only these can be shown: see `images` in the website's next.config.ts. */
const photo = z.url({ protocol: /^https$/, hostname: /^res\.cloudinary\.com$/, error: 'Use a photograph uploaded to Cloudinary (https://res.cloudinary.com/…).' });
const guests = z.int().positive();
/** Typed with spaces, hyphens or brackets, as people write numbers; stored without. */
const typedNumber = z.string().transform((v) => v.replace(/[\s()-]/g, ''));

const rupees = z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter an amount in rupees, such as 15 or 15.50');
/** Never 0: delivery is never free. */
const charge = rupees.refine((v) => Number(v) > 0, 'Enter an amount above 0');
const tariff = z
  .object({ minCharge: charge, maxCharge: charge, perKmCharge: rupees })
  .refine((t) => Number(t.minCharge) <= Number(t.maxCharge), { path: ['maxCharge'], error: 'The maximum delivery charge must not be below the minimum' });

/** Told to visitors of the home page. It changes no price: what is charged comes from the menus and products. */
const offer = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1, 'Give the offer a title').max(100),
  text: z.string().trim().max(500),
  imageUrl: photo.nullable(),
  /** Where its button leads. null: no button. */
  link: z.enum(['/catering', '/snacks']).nullable(),
  isActive: z.boolean(),
});
/** A kind of event. One with the slug of a kind the website knows changes that one; any other is added to them. */
const cateredEvent = z.object({
  slug: z.string().regex(/^[\p{L}\p{N}]+(-[\p{L}\p{N}]+)*$/u).max(100),
  name: z.string().trim().min(1, 'Give the event a name').max(100),
  text: z.string().trim().max(300),
  /** Slugs of the menus that suit it, best first. Empty: every menu does. */
  menus: z.array(z.string().min(1).max(200)).max(200),
  /** null: only the minimum of each menu counts. */
  minGuests: guests.max(100_000).nullable(),
  isActive: z.boolean(),
  /** One the website knows by itself, which the owner does not want to see again. */
  isDeleted: z.boolean().optional(),
});
const unique = <T>(list: T[], key: (item: T) => string) => new Set(list.map(key)).size === list.length;

/** Where the photo of a snack category is kept in `website.categoryPhotos`. A catering category can have the same slug. */
export const snackPhotoKey = (slug: string) => `snacks-${slug}`;

/**
 * Every business setting: its type, its default and whether visitors may see it.
 * The database stores only what the owner has changed.
 * `null` means the owner has not decided yet. Features must handle that openly
 * (hide the phone link, refuse advance payment) and never substitute a guess.
 */
const KITCHEN = 'Three Womens Kitchen';
export const SETTINGS = {
  /** The website was called Zodokarte first. Where that was saved, the kitchen's name takes its place. */
  'business.name': define(true, text.transform((name) => (name === 'Zodokarte' ? KITCHEN : name)), KITCHEN),
  'business.tagline': define(true, text, 'Delicious catering & snacks, made with love and tradition.'),
  'business.logoUrl': define(true, photo.nullable(), null),
  /** Homepage photograph. Until set, the site draws the featured menu on a banana leaf. */
  'business.heroImage': define(true, z.object({ url: photo, alt: text }).nullable(), null),
  /** Photographs for the category pictures on the website, by category. The website draws or picks one for the rest. */
  'website.categoryPhotos': define(true, z.record(z.string().min(1).max(200), photo).refine((all) => Object.keys(all).length <= 200, 'too many photographs'), {}),
  'website.offers': define(true, z.array(offer).max(20, 'Keep up to 20 offers').refine((all) => unique(all, ({ id }) => id), 'the same offer twice'), []),
  /** The owner's switch for “Today's kitchen menu”. */
  'website.showTodaysMenu': define(true, z.boolean(), true),
  'business.phone': define(true, typedNumber.pipe(z.string().regex(/^\+?\d{5,15}$/, 'Enter a phone number such as +91 98765 43210')).nullable(), null),
  'business.whatsapp': define(true, typedNumber.pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the number with its country code, such as +91 98765 43210')).nullable(), null),
  /** When someone answers the phone, Monday first. A day without hours is closed. null: not decided, so the site says nothing. */
  'business.hours': define(true, z.array(window.nullable()).length(7).refine((days) => days.some(Boolean), 'open on at least one day').nullable(), null),
  'callbacks.enabled': define(true, z.boolean(), true),
  /** How far ahead a callback can be asked for. */
  'callbacks.daysAhead': define(true, z.int().min(1).max(90), 14),
  'business.email': define(true, z.email().nullable(), null),
  'business.address': define(true, text.nullable(), null),
  'business.instagramUrl': define(true, z.url({ protocol: /^https$/ }).nullable(), null),
  'business.timezone': define(true, z.string().refine(isTimeZone, 'unknown time zone'), 'Asia/Kolkata'),
  /** Origin for road-distance calculations. */
  'business.kitchenLocation': define(false, z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).nullable(), null),

  'catering.startingPrice': define(true, z.number().positive(), 199),
  'catering.minGuests': define(true, guests, 10),
  'catering.maxGuests': define(true, guests, 2000),
  'catering.events': define(true, z.array(cateredEvent).max(50, 'Keep up to 50 events').refine((all) => unique(all, ({ slug }) => slug), 'There is already an event with this name'), []),
  'catering.advanceNoticeHours': define(true, z.int().min(0), 48),
  /** "Above 100 guests" in the brief. */
  'catering.customizationMinGuests': define(true, guests, 101),
  /** Delivery windows. null: that meal is not offered. */
  'catering.breakfastWindow': define(true, window.nullable(), { start: '07:00', end: '10:00' }),
  'catering.lunchWindow': define(true, window.nullable(), null),
  'catering.eveningWindow': define(true, window.nullable(), { start: '16:00', end: '18:00' }),
  'catering.dinnerWindow': define(true, window.nullable(), null),
  /** What each menu can be booked for, by its id. A menu that is missing here suits every meal. */
  'catering.menuMeals': define(false, z.record(z.uuid(), z.array(z.enum(MEALS)).min(1)), {}),
  /** Breakfast names offered on a menu's form until the owner deletes them. A ticked one becomes a dish. */
  'catering.breakfastItems': define(false, z.array(z.string().trim().min(1).max(100)).max(100), ['Idli', 'Vada', 'Plain Dosa', 'Masala Dosa', 'Pesarattu', 'Upma', 'Pongal', 'Poori', 'Uttapam', 'Mysore Bajji']),
  /** How far ahead the calendar goes. */
  'catering.bookingHorizonDays': define(true, z.int().min(1).max(730), 180),
  /** The owner's switch. Booking also needs limits, an advance and a cancellation policy: see booking-rules.ts. */
  'catering.onlineBookingEnabled': define(false, z.boolean(), false),
  'catering.maxBookingsPerSlot': define(false, z.int().positive().nullable(), null),
  'catering.maxGuestsPerSlot': define(false, guests.nullable(), null),

  /** Farthest road distance for events. null: no limit is set, so staff check each address before confirming. */
  'catering.maxDistanceKm': define(false, z.number().positive().max(5000).nullable(), null),

  /** What the delivery of catering costs, and of nothing else. null: not decided, so the charges by distance band from before still count. */
  'catering.delivery': define(false, tariff.nullable(), null),
  /** Those charges, kept for catering when the zones for snacks change while it has no tariff of its own. */
  'catering.earlierDelivery': define(false, z.array(z.object({ minKm: z.number(), maxKm: z.number().nullable(), baseCharge: rupees.nullable(), perKmCharge: rupees })).nullable(), null),
  /** The same for snacks alone. How far they go, and the minimum order, are in delivery_zones. */
  'snacks.delivery': define(false, tariff.nullable(), null),

  /** The owner's switch. Ordering also needs what ordering-gate.service.ts lists. */
  'snacks.onlineOrderingEnabled': define(false, z.boolean(), false),
  'snacks.cancellationPolicy': define(true, z.string().trim().min(1).max(5000).nullable(), null),

  /** No longer used: bookings are paid in full. Kept so that the stored value stays valid, also for pages opened before. */
  'payments.advance': define(
    true,
    z
      .discriminatedUnion('type', [
        z.object({ type: z.literal('PERCENTAGE'), value: z.number().positive().max(100) }),
        z.object({ type: z.literal('FIXED'), value: z.number().positive() }),
      ])
      .nullable(),
    null,
  ),
  'payments.cancellationPolicy': define(true, z.string().trim().min(1).max(5000).nullable(), null),
  /** Where the site tells the owner about new bookings, orders and callback requests. */
  'notifications.staffEmail': define(false, z.email().nullable(), null),
  'notifications.staffWhatsapp': define(false, typedNumber.pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the number with its country code, such as +91 98765 43210')).nullable(), null),
  /** Owner-approved legal text. Blank lines separate paragraphs; "## " starts a heading. */
  'legal.privacyPolicy': define(true, z.string().trim().min(1).max(50_000).nullable(), null),
  'legal.terms': define(true, z.string().trim().min(1).max(50_000).nullable(), null),
  /** The owner's switch. It also needs a payment provider: see payment-rules.ts. */
  'payments.onlineEnabled': define(false, z.boolean(), false),
  /** How to pay when online payment is off, such as a UPI ID. Shown only to customers with something to pay. */
  'payments.instructions': define(false, z.string().trim().min(1).max(2000).nullable(), null),
  /** true: staff look at a booking request before asking for the payment. false: customers pay straight away. */
  'payments.reviewBookingsFirst': define(false, z.boolean(), true),
  /** Hours a customer has to pay for a booking once staff ask for it. null: no limit, staff decide. */
  'payments.advanceDeadlineHours': define(false, z.int().min(1).max(720).nullable(), null),
  /** How long a snack order, or a booking that is paid straight away, waits for an online payment. */
  'payments.holdMinutes': define(false, z.int().min(5).max(1440), 30),
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTINGS)[K]['schema']>;
