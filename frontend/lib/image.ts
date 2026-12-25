import { z } from "zod";

export const imageSchema = z.object({ url: z.url(), alt: z.string() });
export type Image = z.output<typeof imageSchema>;
