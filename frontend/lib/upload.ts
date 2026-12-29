import { z } from "zod";
import { request, RequestError } from "./browser-api";

const signed = z.object({ url: z.url(), fields: z.record(z.string(), z.string()) });
const uploaded = z.object({ secure_url: z.url() });

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 10;

/** The photograph goes from this browser straight to Cloudinary. Our server only signs the permission. Gives its address. */
export async function uploadPhoto(permission: `/${string}`, file: File, body?: object): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type)) throw new RequestError(0, "TYPE", "Choose a JPG, PNG or WebP photograph.");
  if (file.size > MAX_MB * 1024 * 1024) throw new RequestError(0, "SIZE", `This photograph is larger than ${MAX_MB} MB. Choose a smaller one.`);
  const { url, fields } = await request(signed, "POST", permission, body);
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", file);
  const answer = await fetch(url, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) }).then(
    async (res) => (res.ok ? uploaded.safeParse(await res.json()) : null),
    () => null,
  );
  if (!answer?.success) throw new RequestError(0, "UPLOAD", "The photograph could not be uploaded. Please try again.");
  return answer.data.secure_url;
}
