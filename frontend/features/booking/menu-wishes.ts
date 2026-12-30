import { useSyncExternalStore } from "react";
import { DRAFTS_FORGOTTEN, draftStore, FOR_A_DAY } from "@/lib/draft";

/**
 * What a customer would like changed on a menu, before it is booked. Filled in on the menu's own page and sent with
 * the booking, so both pages share it. Staff decide on it: nothing is priced from it.
 */
export interface MenuWishes {
  /** By dish. null: leave it out. Text: serve this instead, "" while it is not written yet. */
  changes: Record<string, string | null>;
  requirements: string;
  /** Under `OWN_MENU` only: the dishes chosen in place of a menu. */
  own?: OwnDishes;
}
export interface OwnDishes {
  dishes: { name: string; course: string }[];
  /** Not on the kitchen's list. */
  others: string[];
}
/** Stands where a menu's own address name would. */
export const OWN_MENU = "make-your-own";
export const NO_OWN: OwnDishes = { dishes: [], others: [] };
export const NO_WISHES: MenuWishes = { changes: {}, requirements: "" };

type ByMenu = Record<string, MenuWishes>;
const store = draftStore<ByMenu>("menu-wishes", 1, FOR_A_DAY);
const NONE: ByMenu = {};
let current: ByMenu | undefined;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  const forget = () => {
    current = undefined;
    listener();
  };
  listeners.add(listener);
  window.addEventListener(DRAFTS_FORGOTTEN, forget);
  return () => {
    listeners.delete(listener);
    window.removeEventListener(DRAFTS_FORGOTTEN, forget);
  };
}
const read = () => (current ??= store.read() ?? NONE);

export function useMenuWishes(slug: string | null): MenuWishes {
  const all = useSyncExternalStore(subscribe, read, () => NONE);
  return (slug && all[slug]) || NO_WISHES;
}
export function saveMenuWishes(slug: string, wishes: MenuWishes): void {
  current = { ...read(), [slug]: wishes };
  store.save(current);
  tell();
}
/** Keeps them as long as the booking they belong to. */
export const keepMenuWishes = () => store.save(read());
export function forgetMenuWishes(): void {
  current = NONE;
  store.forget();
  tell();
}

export interface MenuRequestBody {
  changes: { dish: string; replacement: string | null }[];
  requirements: string | null;
}
/** As the API takes them. A replacement that was never written is no wish yet. null: nothing is asked for. */
export function toMenuRequest({ changes, requirements }: MenuWishes, isOnMenu: (dish: string) => boolean = () => true): MenuRequestBody | null {
  const body = {
    changes: Object.entries(changes).flatMap(([dish, wish]) => (isOnMenu(dish) && wish?.trim() !== "" ? [{ dish, replacement: wish?.trim() ?? null }] : [])),
    requirements: requirements.trim() || null,
  };
  return body.changes.length > 0 || body.requirements ? body : null;
}
export const toChanges = (list: MenuRequestBody["changes"]): MenuWishes["changes"] => Object.fromEntries(list.map(({ dish, replacement }) => [dish, replacement]));
/** Dishes to be replaced by nothing yet. */
export const unfinished = ({ changes }: MenuWishes) => Object.keys(changes).filter((dish) => changes[dish]?.trim() === "");
