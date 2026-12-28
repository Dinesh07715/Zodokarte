"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { request } from "@/lib/browser-api";
import { settings, useChange } from "./api";
import { PhotoField } from "./photo-field";

const SETTINGS_KEY = ["admin", "settings"];
const PHOTOS = "website.categoryPhotos";

export interface Picture {
  key: string;
  name: string;
}
export interface Pictures {
  events: Picture[];
  tiles: Picture[];
}

/** The pictures of "Shop by categories". */
export function CategoryPhotos({ events, tiles }: Pictures) {
  const query = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => request(settings, "GET", "/admin/settings") });
  const saved = query.data?.values[PHOTOS] as Record<string, string> | undefined;
  // An older API could not save them.
  if (query.data && !saved) return null;
  return (
    <section>
      <h2 className="mb-2 text-2xl text-green">Category photos</h2>
      <p className="mb-5 text-lg text-muted">These pictures are on the home page, under “Shop by categories”. Without your photo, an event shows an example photo and a dish shows a drawing.</p>
      <LoadState query={query} label="category photos">
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      {saved &&
        [
          { title: "Events", pictures: events },
          { title: "Dishes and snacks", pictures: tiles },
        ].map(({ title, pictures }) => (
          <div key={title} className="mb-8">
            <h3 className="mb-4 text-xl text-green">{title}</h3>
            <ul className="grid gap-4 sm:grid-cols-2">
              {pictures.map((picture) => (
                <PhotoCard key={`${picture.key} ${saved[picture.key]}`} picture={picture} saved={saved} />
              ))}
            </ul>
          </div>
        ))}
    </section>
  );
}

function PhotoCard({ picture: { key, name }, saved }: { picture: Picture; saved: Record<string, string> }) {
  const [url, setUrl] = useState(saved[key] ?? "");
  const change = useChange(settings, SETTINGS_KEY);
  const { [key]: current = "", ...others } = saved;
  return (
    <li>
      <form
        aria-label={`Photo for ${name}`}
        className="h-full space-y-4 rounded-lg border border-line bg-white p-5"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PATCH", path: "/admin/settings", body: { values: { [PHOTOS]: url ? { ...others, [key]: url } : others } } });
        }}
      >
        <PhotoField label={name} folder="site" value={url} onChange={setUrl} />
        {url !== current && (
          <Button type="submit" busy={change.isPending} aria-label={`Save the photo for ${name}`}>
            Save
          </Button>
        )}
        <ErrorNotice error={change.error} />
      </form>
    </li>
  );
}
