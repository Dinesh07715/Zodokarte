"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";
import { z } from "zod";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { request } from "@/lib/browser-api";
import { copyPhoto, PHOTO_TYPES, uploadPhoto } from "@/lib/upload";

const status = z.object({ isConnected: z.boolean() });

const isShowable = (url: string) => url.startsWith("https://res.cloudinary.com/") && URL.canParse(url);

/** One photograph: uploaded from the device or taken from a link. While Cloudinary is not connected, only by its address there. */
export function PhotoField({ label, folder, value, onChange, required }: { label: string; folder: "menus" | "dishes" | "products" | "site"; value: string; onChange: (url: string) => void; required?: boolean }) {
  const id = useId();
  const [link, setLink] = useState("");
  const connection = useQuery({ queryKey: ["admin", "uploads"], queryFn: () => request(status, "GET", "/admin/uploads"), staleTime: Infinity });
  const send = useMutation({ mutationFn: async (photo: File | string) => (typeof photo === "string" ? copyPhoto("/admin/uploads", photo, { folder }) : uploadPhoto("/admin/uploads", photo, { folder })), onSuccess: (url) => { setLink(""); onChange(url); } });
  // Uploading from the device is the way, unless the API has said that it cannot be done.
  const isConnected = connection.data?.isConnected !== false;
  return (
    <div className="space-y-3">
      {isConnected && <p className="font-medium">{label}</p>}
      {isShowable(value) && (
        <div className="relative aspect-[4/3] w-full max-w-60 overflow-hidden rounded-md bg-sand">
          <Image src={value} alt="The chosen photograph" fill sizes="240px" className="object-contain" />
        </div>
      )}
      {isConnected ? (
        <>
        <div className="flex flex-wrap gap-3">
          <input
            id={id}
            type="file"
            accept={PHOTO_TYPES.join(",")}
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
            {send.isPending ? "Uploading…" : "Upload from device"}
          </label>
          {value && !required && (
            <Button variant="danger" onClick={() => onChange("")}>
              Remove photograph
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <TextField
            className="min-w-0 grow"
            label="Or paste the link of a picture"
            type="url"
            placeholder="https://…"
            disabled={send.isPending}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onPaste={(e) => {
              e.preventDefault();
              const pasted = e.clipboardData.getData("text").trim();
              setLink(pasted);
              if (pasted) send.mutate(pasted);
            }}
            // Enter uses the link. It must not send the form around it.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (link.trim()) send.mutate(link.trim());
            }}
          />
          <Button variant="secondary" disabled={!link.trim()} busy={send.isPending} onClick={() => send.mutate(link.trim())}>
            Use link
          </Button>
        </div>
        </>
      ) : (
        <TextField label={`${label}, as a Cloudinary address`} hint="Photograph upload is not connected yet. Until then, upload in your Cloudinary account and paste the address here." type="url" placeholder="https://res.cloudinary.com/…" required={required} value={value} onChange={(e) => onChange(e.target.value.trim())} />
      )}
      <ErrorNotice error={send.error} />
    </div>
  );
}
