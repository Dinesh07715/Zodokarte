import { z } from "zod";

const offer = z.object({ id: z.string(), title: z.string(), text: z.string(), imageUrl: z.url().nullable(), link: z.enum(["/catering", "/snacks"]).nullable(), isActive: z.boolean() });
export type Offer = z.output<typeof offer>;
export const offers = z.array(offer);
const savedEvent = z.object({ slug: z.string(), name: z.string(), text: z.string(), menus: z.array(z.string()), minGuests: z.number().nullable(), isActive: z.boolean(), isDeleted: z.boolean().optional() });
/** What the owner has changed about a kind of event, or added. */
export type SavedEvent = z.output<typeof savedEvent>;
export const savedEvents = z.array(savedEvent);
