import { z } from "zod";

const origin = z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin);

const schema = z.object({
  API_URL: origin,
  NEXT_PUBLIC_SITE_URL: origin,
  CLOUDINARY_CLOUD_NAME: z.string().regex(/^[\w-]*$/).optional().transform((v) => v || undefined),
  /** Set by Vercel. Not there on other computers. */
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
  ALLOW_INDEXING: z.enum(["true", "false"]).optional(),
});

/** Server-side configuration. A missing or malformed value stops the build with a clear message. */
const values = schema.parse({
  API_URL: process.env.API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  VERCEL_ENV: process.env.VERCEL_ENV,
  ALLOW_INDEXING: process.env.ALLOW_INDEXING || undefined,
});

const isMainSite = values.VERCEL_ENV === "production";
export const env = {
  ...values,
  /** Vercel's main site may be found unless the owner says no. Its previews never, whatever is set. Anywhere else only if asked. */
  ALLOW_INDEXING: isMainSite ? values.ALLOW_INDEXING !== "false" : !values.VERCEL_ENV && values.ALLOW_INDEXING === "true",
};
