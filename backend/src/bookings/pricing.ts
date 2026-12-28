import { UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type ChargeType } from '../generated/prisma/client.js';
import type { EventDelivery } from '../delivery/delivery.service.js';
import type { AllSettings } from '../settings/settings.service.js';

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

/** Everything on a menu that affects what a customer may order and pay. Load with `pricedMenuInclude`. */
export const pricedMenuInclude = {
  items: {
    orderBy: [{ dish: { category: { sortOrder: 'asc' } } }, { sortOrder: 'asc' }],
    include: {
      dish: { include: { category: true } },
      swapOptions: { include: { replacementDish: { include: { category: true } } } },
    },
  },
} satisfies Prisma.CateringMenuInclude;
export type PricedMenu = Prisma.CateringMenuGetPayload<{ include: typeof pricedMenuInclude }>;
export type PricedAddon = Prisma.MenuAddonGetPayload<{ include: { dish: { include: { category: true } } } }>;

export interface Selection {
  guestCount: number;
  swapOptionIds: string[];
  addonIds: string[];
}

export interface QuoteLine {
  type: 'SWAP' | 'ADDON';
  replacedName: string | null;
  name: string;
  chargeType: ChargeType;
  unitPrice: Decimal;
  totalPrice: Decimal;
}

/** `charge: null`: not known for this address, so it is not in the total and we settle it with the customer. */
export interface QuotedDelivery {
  charge: Decimal | null;
  km: Decimal | null;
}

export interface Quote {
  basePricePerPerson: Decimal;
  pricePerPerson: Decimal;
  additionalCharges: Decimal;
  totalAmount: Decimal;
  advanceAmount: Decimal;
  lines: QuoteLine[];
  /** What the kitchen cooks: the menu after swaps, plus extra dishes. */
  dishes: { dishId: string | null; dishName: string; categoryName: string }[];
  /** null: no address was given. */
  delivery: QuotedDelivery | null;
}

const refuse = (code: string, message: string) => new UnprocessableEntityException({ code, message });
const notOffered = () => refuse('CUSTOMIZATION_UNAVAILABLE', 'One of the chosen changes is no longer offered. Please choose again.');

/**
 * The only place where a booking's price is worked out. It takes choices, never amounts,
 * and refuses anything the owner has not configured.
 */
export function quoteBooking(menu: PricedMenu, addons: PricedAddon[], selection: Selection, settings: AllSettings): Quote {
  const { guestCount, swapOptionIds, addonIds } = selection;
  const minGuests = Math.max(menu.minGuests, settings['catering.minGuests']);
  const maxGuests = Math.min(menu.maxGuests ?? Infinity, settings['catering.maxGuests']);
  if (guestCount < minGuests) throw refuse('TOO_FEW_GUESTS', `${menu.name} needs at least ${minGuests} guests.`);
  if (guestCount > maxGuests) throw refuse('TOO_MANY_GUESTS', `${menu.name} serves up to ${maxGuests} guests.`);

  if ((swapOptionIds.length || addonIds.length) && !menu.isCustomizable) throw notOffered();
  const threshold = menu.customizationMinGuests ?? settings['catering.customizationMinGuests'];
  const assertEnoughGuests = (name: string, own: number | null) => {
    const needed = own ?? threshold;
    if (guestCount < needed) throw refuse('CUSTOMIZATION_NEEDS_MORE_GUESTS', `${name} is available from ${needed} guests.`);
  };

  const servable = (dish: { isActive: boolean; deletedAt: Date | null }) => dish.isActive && !dish.deletedAt;
  const lines: QuoteLine[] = [];
  const swapped = new Map<string, PricedMenu['items'][number]['swapOptions'][number]['replacementDish']>();

  for (const id of swapOptionIds) {
    const item = menu.items.find((i) => i.swapOptions.some((o) => o.id === id));
    const option = item?.swapOptions.find((o) => o.id === id);
    if (!item?.isSwappable || !option?.isActive || !servable(option.replacementDish)) throw notOffered();
    if (swapped.has(item.id)) throw refuse('DISH_SWAPPED_TWICE', `Choose one replacement for ${item.dish.name}.`);
    assertEnoughGuests(option.replacementDish.name, option.minGuests);
    swapped.set(item.id, option.replacementDish);
    lines.push({
      type: 'SWAP',
      replacedName: item.dish.name,
      name: option.replacementDish.name,
      chargeType: 'PER_PERSON',
      unitPrice: option.extraPerPerson,
      totalPrice: option.extraPerPerson.mul(guestCount),
    });
  }
  const chosenAddons = addonIds.map((id) => {
    const addon = addons.find((a) => a.id === id);
    const belongs = addon && (addon.menuId === null || addon.menuId === menu.id);
    if (!belongs || !addon.isActive || (addon.dish && !servable(addon.dish))) throw notOffered();
    assertEnoughGuests(addon.name, addon.minGuests);
    lines.push({
      type: 'ADDON',
      replacedName: null,
      name: addon.name,
      chargeType: addon.chargeType,
      unitPrice: addon.price,
      totalPrice: addon.chargeType === 'FLAT' ? addon.price : addon.price.mul(guestCount),
    });
    return addon;
  });

  const dishes: Quote['dishes'] = menu.items
    .map((item) => swapped.get(item.id) ?? item.dish)
    .filter(servable)
    .map((dish) => ({ dishId: dish.id, dishName: dish.name, categoryName: dish.category.name }));
  if (new Set(dishes.map((d) => d.dishName)).size < dishes.length) {
    throw refuse('DISH_CHOSEN_TWICE', 'The same dish would be served twice. Please choose a different replacement.');
  }
  dishes.push(...chosenAddons.map((a) => ({ dishId: a.dishId, dishName: a.name, categoryName: a.dish?.category.name ?? 'Extras' })));

  const sum = (type: ChargeType) => lines.filter((l) => l.chargeType === type).reduce((total, l) => total.add(l.unitPrice), new Decimal(0));
  const pricePerPerson = menu.pricePerPerson.add(sum('PER_PERSON'));
  const additionalCharges = sum('FLAT');
  const totalAmount = pricePerPerson.mul(guestCount).add(additionalCharges);
  return {
    basePricePerPerson: menu.pricePerPerson,
    pricePerPerson,
    additionalCharges,
    totalAmount,
    advanceAmount: totalAmount, // Paid in full. Only older bookings have an advance that is less.
    lines,
    dishes,
    delivery: null,
  };
}

export const OWN_MENU_NAME = 'Own menu';
type OwnDish = { id: string; name: string; category: { name: string; sortOrder: number } };

/**
 * Dishes chosen one by one. They have no prices, so the food counts as ₹0 and the booking has to wait for staff:
 * see `isPriceOpen`. `minGuests` is that of the smallest menu on sale.
 */
export function quoteOwnMenu(dishes: OwnDish[], own: { dishes: string[]; others: string[] }, guestCount: number, minGuests: number, settings: AllSettings): Quote {
  const least = Math.max(minGuests, settings['catering.minGuests']);
  if (guestCount < least) throw refuse('TOO_FEW_GUESTS', `Your own menu needs at least ${least} guests.`);
  if (guestCount > settings['catering.maxGuests']) throw refuse('TOO_MANY_GUESTS', `We cater for up to ${settings['catering.maxGuests']} guests.`);
  const known = own.dishes.map((name) => {
    const dish = dishes.find((d) => d.name === name);
    if (!dish) throw refuse('DISH_UNAVAILABLE', `${name} is no longer offered. Please look at your dishes again.`);
    return dish;
  });
  known.sort((a, b) => a.category.sortOrder - b.category.sortOrder);
  const chosen = [
    ...known.map((dish) => ({ dishId: dish.id, dishName: dish.name, categoryName: dish.category.name })),
    ...own.others.map((dishName) => ({ dishId: null, dishName, categoryName: 'Other dishes' })),
  ];
  if (chosen.length === 0) throw refuse('MENU_EMPTY', 'Please choose at least one dish.');
  if (new Set(chosen.map((d) => d.dishName.toLowerCase())).size < chosen.length) throw refuse('DISH_CHOSEN_TWICE', 'The same dish is on your menu twice. Please remove one.');
  const zero = new Decimal(0);
  return { basePricePerPerson: zero, pricePerPerson: zero, additionalCharges: zero, totalAmount: zero, advanceAmount: zero, lines: [], dishes: chosen, delivery: null };
}

/** Adds the delivery to the food. Without a known charge the total stays without it, and says so. */
export function addDelivery(quote: Quote, { km, charge }: EventDelivery): Quote {
  if (!charge) return { ...quote, delivery: { charge: null, km } };
  const totalAmount = quote.totalAmount.add(charge);
  return { ...quote, additionalCharges: quote.additionalCharges.add(charge), totalAmount, advanceAmount: totalAmount, delivery: { charge, km } };
}
