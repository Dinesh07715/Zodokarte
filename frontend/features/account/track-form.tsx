"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, Loading, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { OtpForm } from "@/features/auth/otp-form";
import { detailsPath, readReference } from "@/lib/navigation";

/**
 * Number first, then a code to the mobile number. Nothing is said about the order,
 * not even whether it exists, before the visitor has signed in.
 */
export function TrackForm() {
  const router = useRouter();
  const session = useSession();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [reference, setReference] = useState<string | null>(null);

  if (session.isPending) return <Loading />;
  if (!session.data) return <ErrorNotice error={session.error} />;
  if (reference && session.data.user?.role !== "CUSTOMER") {
    return (
      <div className="space-y-5">
        <p className="text-lg">
          To show <strong className="font-semibold">{reference}</strong>, we send a code to the mobile number it was ordered with.
        </p>
        <OtpForm onSignedIn={() => router.push(detailsPath(reference))} />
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
        setError(found ? undefined : "Enter the number as shown on your order, such as ZS- or ZB- and 8 letters or digits.");
        if (!found) return;
        if (session.data.user?.role === "CUSTOMER") router.push(detailsPath(found));
        else setReference(found);
      }}
    >
      <TextField label="Order or booking number" hint="It starts with ZS- for snacks or ZB- for catering." autoCapitalize="characters" autoComplete="off" maxLength={20} error={error} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit">Track</Button>
    </form>
  );
}
