import { z } from "zod";

const origin = z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin);

const schema = z.object({
  API_URL: origin,
  NEXT_PUBLIC_SITE_URL: origin,
  ALLOW_INDEXING: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
});

/** Server-side configuration. A missing or malformed value stops the build with a clear message. */
export const env = schema.parse({
  API_URL: process.env.API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  ALLOW_INDEXING: process.env.ALLOW_INDEXING,
});
