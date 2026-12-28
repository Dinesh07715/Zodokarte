"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { ButtonBar, Field } from "@/components/skeletons";
import { useSession } from "@/features/auth/api";
import { CustomerSignIn } from "@/features/auth/customer-sign-in";
import { detailsPath, readReference } from "@/lib/navigation";

/**
 * Number first, then signing in. Nothing is said about the order,
 * not even whether it exists, before the visitor has signed in.
 */
export function TrackForm() {
  const router = useRouter();
  const session = useSession();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [reference, setReference] = useState<string | null>(null);

  if (!session.data) {
    return (
      <LoadState query={session} label="the form">
        <div className="max-w-md space-y-5">
          <Field />
          <ButtonBar className="w-24" />
        </div>
      </LoadState>
    );
  }
  if (reference && session.data.user?.role !== "CUSTOMER") {
    return (
      <div className="space-y-5">
        <p className="text-lg">
          To show <strong className="font-semibold">{reference}</strong>, sign in with the mobile number or Google account it was ordered with.
        </p>
        <CustomerSignIn next={detailsPath(reference)} onSignedIn={() => router.push(detailsPath(reference))} />
        <Button variant="secondary" onClick={() => setReference(null)}>
          Change order number
        </Button>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="max-w-md space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const found = readReference(text);
        setError(found ? undefined : "Enter the number as shown on your order. It has 9 digits.");
        if (!found) return;
        if (session.data.user?.role === "CUSTOMER") router.push(detailsPath(found));
        else setReference(found);
      }}
    >
      <TextField label="Order or booking number" hint="9 digits. Older numbers that start with ZS- or ZB- work too." autoCapitalize="characters" autoComplete="off" maxLength={20} error={error} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit">Track</Button>
    </form>
  );
}
