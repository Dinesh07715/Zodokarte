"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { request, send } from "@/lib/browser-api";
import { otpSent, useRefreshSession, useSignInMethods } from "./api";

interface OtpFormProps {
  onSignedIn?: () => void;
  initialPhone?: string;
  /** Adds the number to the account that is signed in, instead of signing in with it. */
  connect?: boolean;
}

/** Mobile number, then code. */
export function OtpForm({ onSignedIn, initialPhone = "", connect }: OtpFormProps) {
  const refreshSession = useRefreshSession();
  const queryClient = useQueryClient();
  const { data: methods } = useSignInMethods();
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);

  const ask = useMutation({
    mutationFn: () => request(otpSent, "POST", "/auth/otp/request", { phone }),
    onSuccess: (sent) => {
      setCode("");
      setWait(sent.resendAfterSeconds);
      verify.reset();
    },
  });
  const verify = useMutation({
    mutationFn: () => send("POST", connect ? "/auth/otp/connect" : "/auth/otp/verify", { phone, code }),
    onSuccess: async () => {
      await refreshSession();
      // The number may have opened an earlier account, with its own addresses, bookings and orders.
      if (connect) void queryClient.invalidateQueries();
      onSignedIn?.();
    },
  });

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  if (!ask.data) {
    return (
      <form
        className="max-w-md space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          ask.mutate();
        }}
      >
        {connect && <p className="text-muted">If this number already has an account with us, you continue in that one and your Google account is connected to it.</p>}
        <TextField label="Mobile number" hint={`10 digits. We send a 6-digit code to this number ${methods?.whatsapp ? "on WhatsApp" : "by SMS"}.`} type="tel" autoComplete="tel-national" inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
        <ErrorNotice error={ask.error} />
        <Button type="submit" busy={ask.isPending}>
          {connect ? "Send code" : "Continue with mobile number"}
        </Button>
      </form>
    );
  }
  return (
    <form
      className="max-w-md space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        verify.mutate();
      }}
    >
      <p role="status">
        {ask.data.channel === "DEVELOPMENT_LOG" ? "Development mode: no text message was sent. The code is in the API log." : `We sent a code to ${phone}${ask.data.channel === "WHATSAPP" ? " on WhatsApp" : ""}.`}
      </p>
      <TextField
        label="6-digit code"
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={6}
        autoFocus
        required
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
      />
      <ErrorNotice error={verify.error ?? ask.error} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={verify.isPending} disabled={code.length !== 6}>
          {connect ? "Verify number" : "Sign in"}
        </Button>
        <Button variant="secondary" disabled={wait > 0} busy={ask.isPending} onClick={() => ask.mutate()}>
          {wait > 0 ? `New code in ${wait}s` : "Send a new code"}
        </Button>
        <Button variant="secondary" onClick={() => ask.reset()}>
          Change number
        </Button>
      </div>
    </form>
  );
}
