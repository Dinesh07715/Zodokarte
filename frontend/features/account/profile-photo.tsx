"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, UserRound } from "lucide-react";
import Image from "next/image";
import { useId } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { request } from "@/lib/browser-api";
import { PHOTO_TYPES, uploadPhoto } from "@/lib/upload";
import { profile, type Profile } from "./api";

export const PROFILE_KEY = ["profile"];
export const useProfile = () => useQuery({ queryKey: PROFILE_KEY, queryFn: () => request(profile, "GET", "/account/profile") });

/** Beside the links of the account, once there is one. */
export function AccountPhoto() {
  const { data } = useProfile();
  return data?.photoUrl && <Image src={data.photoUrl} alt="Your photo" width={48} height={48} className="size-12 shrink-0 rounded-full object-cover" />;
}

export function ProfilePhoto({ saved: { photoUrl, canAddPhoto } }: { saved: Profile }) {
  const id = useId();
  const queryClient = useQueryClient();
  const onSuccess = (updated: Profile) => queryClient.setQueryData(PROFILE_KEY, updated);
  const add = useMutation({ mutationFn: async (file: File) => request(profile, "PUT", "/account/photo", { url: await uploadPhoto("/account/photo/upload", file) }), onSuccess });
  const remove = useMutation({ mutationFn: () => request(profile, "DELETE", "/account/photo"), onSuccess });
  if (!canAddPhoto && !photoUrl) return null;
  const isBusy = add.isPending || remove.isPending;
  return (
    <div role="group" aria-label="Your photo" className="mb-8 flex flex-wrap items-center gap-5">
      <div className="relative grid size-28 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-sand text-muted">
        {photoUrl ? <Image src={photoUrl} alt="Your photo" fill sizes="112px" className="object-cover" /> : <UserRound aria-hidden size={48} />}
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-3">
          {canAddPhoto && (
            <div>
              <input
                id={id}
                type="file"
                accept={PHOTO_TYPES.join(",")}
                className="peer sr-only"
                disabled={isBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  remove.reset();
                  if (file) add.mutate(file);
                }}
              />
              <label htmlFor={id} className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md border border-green px-6 py-2.5 font-semibold text-green peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-terracotta hover:bg-green hover:text-white">
                <Camera aria-hidden size={20} />
                {add.isPending ? "Uploading…" : photoUrl ? "Change photo" : "Add a photo"}
              </label>
            </div>
          )}
          {photoUrl && (
            <Button
              variant="danger"
              busy={isBusy}
              onClick={() => {
                add.reset();
                remove.mutate();
              }}
            >
              Remove photo
            </Button>
          )}
        </div>
        <ErrorNotice error={add.error ?? remove.error} />
      </div>
    </div>
  );
}
