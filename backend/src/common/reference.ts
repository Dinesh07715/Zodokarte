import { randomInt } from 'node:crypto';
import { UnprocessableEntityException } from '@nestjs/common';

/** No 0/O or 1/I, because customers read these out on the phone. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** A short number that cannot be guessed from another, such as ZB-7KQ2M9XA. */
export const newReference = (prefix: string) => `${prefix}-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The web address of something the owner names. */
export function slugOf(name: string): string {
  const slug = slugify(name);
  if (!slug) throw new UnprocessableEntityException({ code: 'NAME_UNUSABLE', message: 'Use at least one English letter or number in the name. It becomes the web address.' });
  return slug;
}
