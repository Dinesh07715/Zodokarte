import { randomInt } from 'node:crypto';
import { UnprocessableEntityException } from '@nestjs/common';

/** No 0/O or 1/I, because people read these out. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** What the first digit says. The website tells bookings from snack orders by it, and by the ZB- and ZS- of older ones. */
const FIRST_DIGIT = { booking: '1', order: '2' };
/** The number of a booking or snack order: nine digits that cannot be guessed from another. */
export const newNumber = (kind: keyof typeof FIRST_DIGIT) => FIRST_DIGIT[kind] + String(randomInt(100_000_000)).padStart(8, '0');

/** Such as SKU-7KQ2M9XA. */
export const newReference = (prefix: string) => `${prefix}-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Something deleted gives its address, or its name among others, back for a new one. */
export const retired = (name: string, id: string) => `${name}~${id}`;

/** The web address of something the owner names. */
export function slugOf(name: string): string {
  const slug = slugify(name);
  if (!slug) throw new UnprocessableEntityException({ code: 'NAME_UNUSABLE', message: 'Use at least one English letter or number in the name. It becomes the web address.' });
  return slug;
}
