"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Image, { type StaticImageData } from "next/image";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { PhotoField } from "./photo-field";

export interface PhotoCardProps {
  name: string;
  folder: "menus" | "dishes" | "products" | "site";
  /** The owner's own. Empty: there is none. */
  current: string;
  /** What customers see until there is one. */
  example?: StaticImageData;
  /** Empty: take the photo away. */
  onSave: (url: string) => Promise<unknown>;
}

/** One picture of the website, which can be changed on the spot. Give it a `key` with `current`, so that it starts afresh once saved. */
export function PhotoCard({ name, folder, current, example, onSave }: PhotoCardProps) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState(current);
  const save = useMutation({ mutationFn: onSave, onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin"] }) });
  return (
    <li>
      <form
        aria-label={`Photo for ${name}`}
        className="h-full space-y-4 rounded-lg border border-line bg-white p-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(url);
        }}
      >
        <PhotoField label={name} folder={folder} value={url} onChange={setUrl} />
        {!url && example && (
          <figure>
            <div className="relative aspect-[4/3] w-full max-w-60 overflow-hidden rounded-md bg-sand">
              <Image src={example} alt="" fill sizes="240px" className="object-cover" />
            </div>
            <figcaption className="mt-1 text-muted">An example photo, shown until you choose yours</figcaption>
          </figure>
        )}
        {!url && !example && <p className="text-muted">No photo yet</p>}
        {url !== current && (
          <Button type="submit" busy={save.isPending} aria-label={`Save the photo for ${name}`}>
            Save
          </Button>
        )}
        <ErrorNotice error={save.error} />
      </form>
    </li>
  );
}
