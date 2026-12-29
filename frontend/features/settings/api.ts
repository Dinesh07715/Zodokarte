import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { apiGet } from "@/lib/api";
import { imageSchema } from "@/lib/image";
import { offers, savedEvents } from "./schemas";

const dayHours = z.object({ start: z.string(), end: z.string() }).nullable();
/** Monday first. `null` for a day: closed. */
const hours = z.array(dayHours).length(7);
export type Hours = z.output<typeof hours>;

const publicSettings = z
  .object({
    "business.name": z.string(),
    "business.tagline": z.string(),
    "business.logoUrl": z.string().nullable(),
    "business.heroImage": imageSchema.nullable(),
    "website.categoryPhotos": z.record(z.string(), z.url()).default({}),
    // Missing in the answers of an older API.
    "website.offers": offers.default([]),
    "website.showTodaysMenu": z.boolean().default(true),
    "catering.events": savedEvents.default([]),
    "business.phone": z.string().nullable(),
    "business.whatsapp": z.string().nullable(),
    "business.hours": hours.nullable(),
    "callbacks.enabled": z.boolean(),
    "callbacks.daysAhead": z.number(),
    "business.email": z.string().nullable(),
    "business.address": z.string().nullable(),
    "business.instagramUrl": z.string().nullable(),
    "catering.startingPrice": z.number(),
    "catering.minGuests": z.number(),
    "catering.maxGuests": z.number(),
    "catering.advanceNoticeHours": z.number(),
    "catering.breakfastNoticeHours": z.number().default(24),
    "payments.cancellationPolicy": z.string().nullable(),
    "snacks.cancellationPolicy": z.string().nullable(),
    "legal.privacyPolicy": z.string().nullable(),
    "legal.terms": z.string().nullable(),
  })
  .transform((s) => ({
    name: s["business.name"],
    tagline: s["business.tagline"],
    logoUrl: s["business.logoUrl"],
    heroImage: s["business.heroImage"],
    /** By `CategoryTile.key`. */
    categoryPhotos: s["website.categoryPhotos"],
    offers: s["website.offers"].filter(({ isActive }) => isActive),
    showTodaysMenu: s["website.showTodaysMenu"],
    events: s["catering.events"],
    phone: s["business.phone"],
    whatsapp: s["business.whatsapp"],
    hours: s["business.hours"],
    callbacks: { enabled: s["callbacks.enabled"], daysAhead: s["callbacks.daysAhead"] },
    email: s["business.email"],
    address: s["business.address"],
    instagramUrl: s["business.instagramUrl"],
    startingPrice: s["catering.startingPrice"],
    minGuests: s["catering.minGuests"],
    maxGuests: s["catering.maxGuests"],
    noticeHours: s["catering.advanceNoticeHours"],
    breakfastNoticeHours: s["catering.breakfastNoticeHours"],
    cancellationPolicy: s["payments.cancellationPolicy"],
    snackPolicy: s["snacks.cancellationPolicy"],
    privacyPolicy: s["legal.privacyPolicy"],
    terms: s["legal.terms"],
  }));

export type Settings = z.output<typeof publicSettings>;

/** Contact details, rules and texts the owner controls. `null` means not decided: leave it out of the page. */
export async function getSettings(): Promise<Settings> {
  "use cache";
  cacheLife("content");
  cacheTag("settings");
  return apiGet("/settings/public", publicSettings);
}
