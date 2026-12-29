"use client";

import { useQuery } from "@tanstack/react-query";
import type { StaticImageData } from "next/image";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { request } from "@/lib/browser-api";
import { requestChange, settings } from "./api";
import { PhotoCard } from "./photo-card";

const PHOTOS = "website.categoryPhotos";

export interface Picture {
  key: string;
  name: string;
  example?: StaticImageData;
}

/** The pictures of the categories on the website. */
export function CategoryPhotos({ pictures, help }: { pictures: Picture[]; help: string }) {
  const query = useQuery({ queryKey: ["admin", "settings"], queryFn: () => request(settings, "GET", "/admin/settings") });
  const saved = query.data?.values[PHOTOS] as Record<string, string> | undefined;
  // An older API could not save them.
  if (query.data && !saved) return null;
  const save = async (key: string, url: string) => {
    // They are saved as a whole, so with what the others are by now.
    const now = (await request(settings, "GET", "/admin/settings")).values[PHOTOS] as Record<string, string>;
    const photos = Object.fromEntries(Object.entries({ ...now, [key]: url }).filter(([, photo]) => photo));
    return requestChange(settings, "PATCH", "/admin/settings", { values: { [PHOTOS]: photos } });
  };
  return (
    <section>
      <p className="mb-5 text-lg text-muted">{help}</p>
      <LoadState query={query} label="category photos">
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      {saved && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {pictures.map(({ key, name, example }) => (
            <PhotoCard key={`${key} ${saved[key]}`} name={name} folder="site" current={saved[key] ?? ""} example={example} onSave={(url) => save(key, url)} />
          ))}
        </ul>
      )}
    </section>
  );
}
