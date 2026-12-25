import type { PackagingType } from '../src/generated/prisma/client.js';

/** Starting values from the project brief and the owner's current site. After the first run, the database is the source of truth. */

/** Descriptions and dishes come from the owner's current site (docs/reference-site.md). */
export const cateringMenus = [
  {
    slug: 'everyday-veg-meal',
    name: 'Everyday Veg Meal',
    pricePerPerson: '149',
    minGuests: 10,
    isFeatured: true,
    description: 'The simple, satisfying plate we send out for office lunches and small gatherings.',
    dishes: ['White Rice', 'Veg Curry', 'Sambar', 'Chutney', 'Curd', 'Papad'],
  },
  {
    slug: 'classic-andhra-thali',
    name: 'Classic Andhra Thali',
    pricePerPerson: '180',
    minGuests: 10,
    isFeatured: false,
    description: "Our home-style thali: rice, the day's pappu and curry, and a sweet to finish.",
    dishes: ['White Rice', 'Veg Curry', 'Pappu (Dal)', 'Rasam / Sambar', 'Sweet', 'Curd', 'Papad'],
  },
  {
    slug: 'bagara-special',
    name: 'Bagara Special',
    pricePerPerson: '200',
    minGuests: 10,
    isFeatured: false,
    description: 'Bagara rice with stuffed brinjal curry and tomato pappu, a festive favourite.',
    dishes: ['White Rice', 'Bagara Rice', 'Guthuvankaya Curry', 'Tomato Pappu', 'Vegetable Sambar', 'Roti Pachadi', 'Kalajamun', 'Curd / Raitha', 'Papad', 'Plates'],
  },
  {
    slug: 'festive-veg-spread',
    name: 'Festive Veg Spread',
    pricePerPerson: '240',
    minGuests: 10,
    isFeatured: true,
    description: 'Two rices, a fry and a sweet. The plate most of our housewarmings go out with.',
    dishes: ['White Rice', 'Bagara Rice', 'Veg Curry', 'Roti', 'Sambar', 'Pachadi', 'Fry', 'Sweet', 'Papad'],
  },
  {
    slug: 'pulihara-feast',
    name: 'Pulihara Feast',
    pricePerPerson: '250',
    minGuests: 10,
    isFeatured: false,
    description: 'Tamarind rice, a fry, mirchi bajji and a sweet: our temple-function menu.',
    dishes: ['White Rice', 'Pulihara', 'Veg Curry', 'Pappu / Sambar', 'Roti', 'Pachadi', 'Fry', 'Mirchi Bajji', 'Sweet', 'Papad'],
  },
  {
    slug: 'biryani-celebration',
    name: 'Biryani Celebration',
    pricePerPerson: '250',
    minGuests: 30,
    isFeatured: false,
    description: 'Vegetable biryani with mushroom curry, kaddu kheer and bajji.',
    dishes: ['Vegetable Biryani', 'Raitha', 'Roti', 'Mushroom Curry', 'Sambar', 'White Rice', 'Roti Pachadi', 'Kaddu Kheer', 'Mirchi Bajji', 'Curd'],
  },
  {
    slug: 'chintapandu-pulihara-platter',
    name: 'Chintapandu Pulihara Platter',
    pricePerPerson: '250',
    minGuests: 30,
    isFeatured: false,
    description: 'Old-style tamarind rice with paneer curry, bendakaya fry and buri sweet.',
    dishes: ['Chintapandu Pulihara', 'Buri Sweet', 'Mirchi Bajji', 'Tomato Pappu', 'Paneer Curry', 'Bendakaya Fry', 'Sambar', 'White Rice', 'Roti Pachadi', 'Papad', 'Curd'],
  },
  {
    slug: 'grand-wedding-spread',
    name: 'Grand Wedding Spread',
    pricePerPerson: '290',
    minGuests: 40,
    isFeatured: true,
    description: 'Our largest menu: biryani, paneer curry, bajji, sweet and the full thali besides.',
    dishes: ['Sweet', 'Vegetable Biryani', 'Paneer Curry', 'Raitha', 'Bajji', 'Roti', 'White Rice', 'Veg Curry', 'Pappu (Dal)', 'Sambar', 'Curd', 'Papad'],
  },
];

export const dishCategories = [
  { slug: 'starters', name: 'Starters', dishes: ['Bajji', 'Mirchi Bajji'] },
  { slug: 'rice', name: 'Rice', dishes: ['White Rice', 'Bagara Rice', 'Pulihara', 'Chintapandu Pulihara', 'Vegetable Biryani'] },
  { slug: 'breads', name: 'Breads', dishes: ['Roti'] },
  { slug: 'dal', name: 'Dal', dishes: ['Pappu (Dal)', 'Tomato Pappu', 'Pappu / Sambar'] },
  { slug: 'curries', name: 'Curries', dishes: ['Veg Curry', 'Guthuvankaya Curry', 'Mushroom Curry', 'Paneer Curry'] },
  { slug: 'fry-items', name: 'Fry Items', dishes: ['Fry', 'Bendakaya Fry'] },
  { slug: 'sambar-and-rasam', name: 'Sambar and Rasam', dishes: ['Sambar', 'Vegetable Sambar', 'Rasam / Sambar'] },
  { slug: 'chutneys', name: 'Chutneys', dishes: ['Chutney', 'Pachadi', 'Roti Pachadi'] },
  { slug: 'pickles', name: 'Pickles', dishes: [] },
  { slug: 'sweets', name: 'Sweets', dishes: ['Sweet', 'Kalajamun', 'Buri Sweet'] },
  { slug: 'desserts', name: 'Desserts', dishes: ['Kaddu Kheer'] },
  { slug: 'accompaniments', name: 'Accompaniments', dishes: ['Curd', 'Raitha', 'Curd / Raitha', 'Papad', 'Plates'] },
];

/** Dishes that stand for whatever is cooked that day. */
export const rotatingDishes = ['Veg Curry', 'Pappu (Dal)', 'Pappu / Sambar', 'Rasam / Sambar'];

/** Contact details, delivery windows and advance published on the owner's current site. */
export const businessSettings = [
  { key: 'business.phone', value: '+919553268695' },
  { key: 'business.whatsapp', value: '+919553268695' },
  { key: 'business.address', value: 'PJR Enclave Rd, Santhi Nagar, Chanda Nagar, Hyderabad, Telangana 500050' },
  { key: 'business.instagramUrl', value: 'https://www.instagram.com/zodokartefamily/' },
  { key: 'catering.lunchWindow', value: { start: '11:00', end: '14:00' } },
  { key: 'catering.dinnerWindow', value: { start: '18:00', end: '21:00' } },
  { key: 'payments.advance', value: { type: 'PERCENTAGE', value: 25 } },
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
