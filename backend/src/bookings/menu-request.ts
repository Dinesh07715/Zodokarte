import type { Prisma } from '../generated/prisma/client.js';

export const MENU_REQUEST_STATES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type MenuRequestState = (typeof MENU_REQUEST_STATES)[number];

// Types, not interfaces: only those count as JSON.
/** `replacement: null`: the dish is left out. */
export type MenuChange = { dish: string; replacement: string | null };
export type MenuWishes = { changes: MenuChange[]; requirements: string | null };
export type PackageDish = { dishId: string | null; dishName: string; categoryName: string };

/** What a customer asked to have changed on a menu, and what staff decided. Kept with the booking in `policySnapshot`. */
export type MenuRequest = {
  state: MenuRequestState;
  /** The customer chose the dishes instead of a package, so there is no price until staff set one. */
  isOwn?: true;
  /** The dishes of the package as it was booked, before any request. Extras with their own price are not among them. */
  package: PackageDish[];
  asked: MenuWishes;
  /** Approved requests only. May differ from what was asked. */
  agreed: MenuWishes | null;
  /** The lines of the booking that this approval added, so that a second decision can replace them. */
  chargeIds: string[];
  note: string | null;
  decidedAt: string | null;
};

/** The first change that names no dish of the package, or names one twice. */
export function strayChange(dishes: PackageDish[], changes: MenuChange[]): MenuChange | undefined {
  return changes.find(({ dish }, i) => !dishes.some((d) => d.dishName === dish) || changes.findIndex((c) => c.dish === dish) !== i);
}

/** The package with changes applied, each dish in its place. `sortOrder` stays that of the original. */
export function changedDishes(dishes: PackageDish[], changes: MenuChange[]): (PackageDish & { sortOrder: number })[] {
  const byDish = new Map(changes.map((change) => [change.dish, change.replacement]));
  return dishes.flatMap((dish, sortOrder) => {
    const replacement = byDish.get(dish.dishName);
    if (replacement === null) return [];
    return [replacement === undefined ? { ...dish, sortOrder } : { dishId: null, dishName: replacement, categoryName: dish.categoryName, sortOrder }];
  });
}

/** In one line, for messages. */
export const wishesText = ({ changes, requirements }: MenuWishes): string =>
  [...changes.map(({ dish, replacement }) => (replacement === null ? `without ${dish}` : `${replacement} instead of ${dish}`)), ...(requirements ? [requirements] : [])].join('; ');

export const menuRequestOf = ({ policySnapshot }: { policySnapshot: Prisma.JsonValue }): MenuRequest | null => (policySnapshot as { menuRequest?: MenuRequest }).menuRequest ?? null;
/** Without a package nobody knows the price of the food before staff decide. */
export const isPriceOpen = (booking: { policySnapshot: Prisma.JsonValue }): boolean => {
  const request = menuRequestOf(booking);
  return !!request?.isOwn && request.state === 'PENDING';
};
/** Nothing may be paid or confirmed while it waits. */
export const isWaiting = (booking: { policySnapshot: Prisma.JsonValue }): boolean => menuRequestOf(booking)?.state === 'PENDING';
