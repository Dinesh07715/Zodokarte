"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import Image from "next/image";
import { useId } from "react";
import { z } from "zod";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { request, RequestError } from "@/lib/browser-api";

const status = z.object({ isConnected: z.boolean() });
const signed = z.object({ url: z.url(), fields: z.record(z.string(), z.string()) });
const uploaded = z.object({ secure_url: z.url() });

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 10;

/** The photograph goes from this browser straight to Cloudinary. Our server only signs the permission. */
async function upload(folder: string, file: File): Promise<string> {
  if (!TYPES.includes(file.type)) throw new RequestError(0, "TYPE", "Choose a JPG, PNG or WebP photograph.");
  if (file.size > MAX_MB * 1024 * 1024) throw new RequestError(0, "SIZE", `This photograph is larger than ${MAX_MB} MB. Choose a smaller one.`);
  const { url, fields } = await request(signed, "POST", "/admin/uploads", { folder });
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  body.append("file", file);
  const answer = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(120_000) }).then(
    async (res) => (res.ok ? uploaded.safeParse(await res.json()) : null),
    () => null,
  );
  if (!answer?.success) throw new RequestError(0, "UPLOAD", "The photograph could not be uploaded. Please try again.");
  return answer.data.secure_url;
}

const isShowable = (url: string) => url.startsWith("https://res.cloudinary.com/") && URL.canParse(url);

/** One photograph: uploaded from the device or, while Cloudinary is not connected, by its address there. */
export function PhotoField({ label, folder, value, onChange, required }: { label: string; folder: "menus" | "dishes" | "products" | "site"; value: string; onChange: (url: string) => void; required?: boolean }) {
  const id = useId();
  const connection = useQuery({ queryKey: ["admin", "uploads"], queryFn: () => request(status, "GET", "/admin/uploads"), staleTime: Infinity });
  const send = useMutation({ mutationFn: (file: File) => upload(folder, file), onSuccess: onChange });
  const isConnected = connection.data?.isConnected;
  return (
    <div className="space-y-3">
      {isConnected && <p className="font-medium">{label}</p>}
      {isShowable(value) && (
        <div className="relative aspect-[4/3] w-full max-w-60 overflow-hidden rounded-md bg-sand">
          <Image src={value} alt="The chosen photograph" fill sizes="240px" className="object-contain" />
        </div>
      )}
      {isConnected ? (
        <div className="flex flex-wrap gap-3">
          <input
            id={id}
            type="file"
            accept={TYPES.join(",")}
            className="peer sr-only"
            disabled={send.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) send.mutate(file);
            }}
          />
          <label htmlFor={id} className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md border border-green px-6 py-2.5 font-semibold text-green peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-terracotta hover:bg-green hover:text-white">
            <ImagePlus aria-hidden size={20} />
            {send.isPending ? "Uploading…" : value ? "Choose another photograph" : "Choose a photograph"}
          </label>
          {value && !required && (
            <Button variant="danger" onClick={() => onChange("")}>
              Remove photograph
            </Button>
          )}
        </div>
      ) : (
        <TextField label={`${label}, as a Cloudinary address`} hint="Photograph upload is not connected yet. Until then, upload in your Cloudinary account and paste the address here." type="url" placeholder="https://res.cloudinary.com/…" required={required} value={value} onChange={(e) => onChange(e.target.value.trim())} />
      )}
      <ErrorNotice error={send.error} />
    </div>
  );
}
