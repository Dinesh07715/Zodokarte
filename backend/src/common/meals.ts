import type { MealSlot, Prisma } from '../generated/prisma/client.js';

/** What customers choose from, in the order of the day. */
export const MEALS = ['BREAKFAST', 'LUNCH', 'EVENING', 'DINNER'] as const;
export type Meal = (typeof MEALS)[number];

/**
 * The database counts and closes two halves of a day. Tiffin shares its half with the meal beside it, so that
 * offering it needed no migration. A booking keeps the meal itself in `policy_snapshot.meal`.
 */
export const HALF_OF: Record<Meal, MealSlot> = { BREAKFAST: 'LUNCH', LUNCH: 'LUNCH', EVENING: 'DINNER', DINNER: 'DINNER' };

/** Bookings made before tiffin was offered name no meal: it is that of their half. */
export const mealOf = ({ slot, policySnapshot }: { slot: MealSlot; policySnapshot: Prisma.JsonValue }): Meal =>
  MEALS.find((meal) => meal === (policySnapshot as { meal?: string } | null)?.meal) ?? slot;

/** In a sentence. */
export const MEAL_WORDS: Record<Meal, string> = { BREAKFAST: 'breakfast (tiffin)', LUNCH: 'lunch', EVENING: 'evening tiffin', DINNER: 'dinner' };

/** The meals a menu can be booked for. One the owner has not decided on suits all of them. */
export const mealsOf = (chosen: Record<string, Meal[]>, menuId: string): Meal[] => chosen[menuId] ?? [...MEALS];
