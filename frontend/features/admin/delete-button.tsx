"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { Button, ErrorNotice } from "@/components/form";
import { requestChange } from "./api";

interface Props {
  name: string;
  /** What else happens. */
  children?: ReactNode;
}

/** Deletes only after a second press. */
export function ConfirmDelete({ name, children, busy, error, onConfirm }: Props & { busy: boolean; error: unknown; onConfirm: () => void }) {
  const [isAsked, setIsAsked] = useState(false);
  if (!isAsked) {
    return (
      <Button variant="danger" aria-label={`Delete ${name}`} onClick={() => setIsAsked(true)}>
        Delete
      </Button>
    );
  }
  return (
    <div role="group" aria-label={`Delete ${name}`} className="w-full basis-full space-y-3 rounded-lg border border-line bg-white p-4">
      <p className="text-lg font-medium">Delete {name}? This cannot be undone.</p>
      {children && <p>{children}</p>}
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" busy={busy} onClick={onConfirm}>
          Yes, delete it
        </Button>
        <Button variant="secondary" autoFocus onClick={() => setIsAsked(false)}>
          Keep it
        </Button>
      </div>
      <ErrorNotice error={error} />
    </div>
  );
}

/** `backTo` is for the page of the thing itself, which is gone afterwards. */
export function DeleteButton({ path, backTo, ...props }: Props & { path: `/admin/${string}`; backTo?: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const remove = useMutation({
    mutationFn: () => requestChange(z.unknown(), "DELETE", path),
    onSuccess: async () => {
      if (backTo) router.push(backTo);
      // Other lists may name it too. The page being left must not ask for it again.
      await client.invalidateQueries({ queryKey: ["admin"], refetchType: backTo ? "none" : "active" });
      await client.invalidateQueries({ queryKey: ["admin", "attention"] });
    },
  });
  return <ConfirmDelete {...props} busy={remove.isPending || remove.isSuccess} error={remove.error} onConfirm={() => remove.mutate()} />;
}
