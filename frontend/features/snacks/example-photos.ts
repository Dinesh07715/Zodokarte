import type { StaticImageData } from "next/image";
import all from "./category-photos/all.jpg";
import fried from "./category-photos/fried.jpg";
import healthy from "./category-photos/healthy.jpg";
import hots from "./category-photos/hots.jpg";
import pickles from "./category-photos/pickles.jpg";
import powders from "./category-photos/powders.jpg";
import premix from "./category-photos/premix.jpg";
import spices from "./category-photos/spices.jpg";
import sweets from "./category-photos/sweets.jpg";
import traditional from "./category-photos/traditional.jpg";

export const ALL_SNACKS_PHOTO = all;

/** Every photo is of vegetarian food, so none of them suits these. */
const NOT_VEGETARIAN = /non.?veg|chicken|mutton|fish|prawn|egg/i;

/** By the owner's name for the category. The first that fits is used. */
const EXAMPLES: [RegExp, StaticImageData][] = [
  [/pre.?mix|flour|millet/i, premix],
  [/pickle|pachadi|avakaya/i, pickles],
  [/powder|podi|karam/i, powders],
  [/spice|masala/i, spices],
  [/sweet|laddu|mithai/i, sweets],
  [/healthy|nut|dry fruit/i, healthy],
  [/fried|fry/i, fried],
  [/\bhot|mixture|namkeen|savou?ry/i, hots],
  [/traditional|andhra/i, traditional],
];

/** An example, for as long as the owner has no photo of their own. */
export const examplePhoto = (name: string) => (NOT_VEGETARIAN.test(name) ? undefined : EXAMPLES.find(([pattern]) => pattern.test(name))?.[1]);

const PRODUCT_EXAMPLES: [RegExp, StaticImageData][] = [
  [/samosa/i, all],
  [/pakod|pakor/i, fried],
  [/jalebi/i, sweets],
  [/masala vada|paruppu/i, traditional],
];

/** Only a photo of that same food. A picture of another would mislead. */
export const exampleProductPhoto = (name: string) => (NOT_VEGETARIAN.test(name) ? undefined : PRODUCT_EXAMPLES.find(([pattern]) => pattern.test(name))?.[1]);
