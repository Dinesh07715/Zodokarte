import { randomInt } from 'node:crypto';

/** No 0/O or 1/I, because customers read these out on the phone. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** A short number that cannot be guessed from another, such as ZB-7KQ2M9XA. */
export const newReference = (prefix: string) => `${prefix}-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
