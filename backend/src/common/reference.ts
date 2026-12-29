import { randomInt } from 'node:crypto';
import { ConflictException, UnprocessableEntityException } from '@nestjs/common';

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

/**
 * The web address of something new. An address stays when its owner is renamed, so another one may still have it: then this one
 * gets a number. A second one of the same name would be a mistake, and is refused in words that say where the first one is.
 */
export async function freeSlug(name: string, what: string, holderOf: (slug: string) => Promise<{ name: string } | null>): Promise<string> {
  const slug = slugOf(name);
  for (let n = 1; ; n++) {
    const free = n === 1 ? slug : `${slug}-${n}`;
    const holder = await holderOf(free);
    if (!holder) return free;
    if (holder.name.trim().toLowerCase() === name.trim().toLowerCase()) {
      throw new ConflictException({ code: 'NAME_TAKEN', message: `You already have a ${what} called “${holder.name}”. It may be hidden. Find it in your list and change it, or choose another name.` });
    }
  }
}
