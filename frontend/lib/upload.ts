import { z } from "zod";
import { request, RequestError } from "./browser-api";

const signed = z.object({ url: z.url(), fields: z.record(z.string(), z.string()) });
const uploaded = z.object({ secure_url: z.url() });

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 10;

/** Cloudinary fetches a photograph from its address on another website, and keeps a copy. */
export function copyPhoto(permission: `/${string}`, address: string, body?: object): Promise<string> {
  if (!URL.canParse(address) || new URL(address).protocol !== "https:") throw new RequestError(0, "LINK", "Paste the whole link of the picture. It starts with https://");
  return address.startsWith("https://res.cloudinary.com/") ? Promise.resolve(address) : send(permission, address, body, "This link did not give us a picture. Open the picture itself, copy its image address and paste that, or upload the photograph from your device.");
}

/** The photograph goes from this browser straight to Cloudinary. Our server only signs the permission. Gives its address. */
export async function uploadPhoto(permission: `/${string}`, file: File, body?: object): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type)) throw new RequestError(0, "TYPE", "Choose a JPG, PNG or WebP photograph.");
  if (file.size > MAX_MB * 1024 * 1024) throw new RequestError(0, "SIZE", `This photograph is larger than ${MAX_MB} MB. Choose a smaller one.`);
  return send(permission, file, body, "The photograph could not be uploaded. Please try again.");
}

async function send(permission: `/${string}`, file: File | string, body: object | undefined, problem: string): Promise<string> {
  const { url, fields } = await request(signed, "POST", permission, body);
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", file);
  const answer = await fetch(url, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) }).then(
    async (res) => (res.ok ? uploaded.safeParse(await res.json()) : null),
    () => null,
  );
  if (!answer?.success) throw new RequestError(0, "UPLOAD", problem);
  return answer.data.secure_url;
}
