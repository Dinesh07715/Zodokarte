import { z } from "zod";
import { apiGet } from "@/lib/api";

const publicSettings = z.object({
  "business.name": z.string(),
  "business.tagline": z.string(),
  "catering.startingPrice": z.number(),
  "catering.minGuests": z.number(),
  "catering.maxGuests": z.number(),
  "catering.advanceNoticeHours": z.number(),
});

export function getPublicSettings() {
  return apiGet("/settings/public", publicSettings);
}
