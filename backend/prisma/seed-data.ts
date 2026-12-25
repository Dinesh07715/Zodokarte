import type { PackagingType } from '../src/generated/prisma/client.js';

/** Starting values from the project brief. After the first run, the database is the source of truth. */

export const cateringMenus = [
  { slug: 'everyday-veg-meal', name: 'Everyday Veg Meal', pricePerPerson: '149', minGuests: 10, isFeatured: true },
  { slug: 'classic-andhra-thali', name: 'Classic Andhra Thali', pricePerPerson: '180', minGuests: 10 },
  { slug: 'bagara-special', name: 'Bagara Special', pricePerPerson: '200', minGuests: 10 },
  { slug: 'festive-veg-spread', name: 'Festive Veg Spread', pricePerPerson: '240', minGuests: 10, isFeatured: true },
  { slug: 'pulihara-feast', name: 'Pulihara Feast', pricePerPerson: '250', minGuests: 10 },
  { slug: 'biryani-celebration', name: 'Biryani Celebration', pricePerPerson: '250', minGuests: 30 },
  { slug: 'chintapandu-pulihara-platter', name: 'Chintapandu Pulihara Platter', pricePerPerson: '250', minGuests: 30 },
  { slug: 'grand-wedding-spread', name: 'Grand Wedding Spread', pricePerPerson: '290', minGuests: 40, isFeatured: true },
];

export const dishCategories = [
  { slug: 'starters', name: 'Starters' },
  { slug: 'rice', name: 'Rice' },
  { slug: 'dal', name: 'Dal' },
  { slug: 'curries', name: 'Curries' },
  { slug: 'fry-items', name: 'Fry Items' },
  { slug: 'sambar-and-rasam', name: 'Sambar and Rasam' },
  { slug: 'chutneys', name: 'Chutneys' },
  { slug: 'pickles', name: 'Pickles' },
  { slug: 'sweets', name: 'Sweets' },
  { slug: 'desserts', name: 'Desserts' },
];

export const productCategories = [
  { slug: 'traditional-andhra-snacks', name: 'Traditional Andhra Snacks' },
  { slug: 'fried-snacks', name: 'Fried Snacks' },
  { slug: 'dry-mixtures', name: 'Dry Mixtures' },
  { slug: 'laddus-and-sweets', name: 'Laddus and Sweets' },
  { slug: 'festival-specials', name: 'Festival Specials' },
  { slug: 'travel-friendly-snacks', name: 'Travel-Friendly Snacks' },
];

/** Drafts, so never public. The owner replaces them with the 12 real snacks. */
export const placeholderProducts = Array.from({ length: 12 }, (_, i) => ({
  slug: `placeholder-snack-${i + 1}`,
  name: `Placeholder snack ${i + 1}`,
}));

/** Delivery charges are not in the brief, so they stay unset (manual confirmation). */
export const deliveryZones: { name: string; minKm: number; maxKm: number | null; allowedPackaging: PackagingType[] }[] = [
  { name: 'Local (up to 30 km)', minKm: 0, maxKm: 30, allowedPackaging: ['FRESH', 'TRAVEL_SAFE', 'VACUUM_SEALED'] },
  { name: 'Regional (30–200 km)', minKm: 30, maxKm: 200, allowedPackaging: ['TRAVEL_SAFE', 'VACUUM_SEALED'] },
  { name: 'Long distance (over 200 km)', minKm: 200, maxKm: null, allowedPackaging: ['VACUUM_SEALED'] },
];
