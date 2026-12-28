"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "./form";

/** For parts that our server fills in: asks it for them again, and leaves the rest of the page alone. */
export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <Button variant="secondary" busy={isPending} onClick={() => startTransition(() => router.refresh())}>
      Retry
    </Button>
  );
}
