import type { SLOTS } from "@/features/booking/api";

/** Whether a menu is for breakfast or evening tiffin alone. Other menus can be booked for these too. */
export const isTiffinOnly = (meals: readonly (typeof SLOTS)[number][]) => meals.length > 0 && !meals.includes("LUNCH") && !meals.includes("DINNER");
