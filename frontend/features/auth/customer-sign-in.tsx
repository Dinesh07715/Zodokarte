"use client";

import { Loading } from "@/components/form";
import { TextLink } from "@/components/section";
import { useSignInMethods } from "./api";
import { GoogleLink } from "./google-link";
import { OtpForm } from "./otp-form";

interface CustomerSignInProps {
  /** Page to open after Google. With a code the customer stays here, and `onSignedIn` decides. */
  next: string;
  onSignedIn?: () => void;
  /** Runs before the browser leaves for Google. Keep here what the page would forget. */
  onLeave?: () => void;
  initialPhone?: string;
}

/** Every way to sign in that works at the moment. */
export function CustomerSignIn({ next, onSignedIn, onLeave, initialPhone }: CustomerSignInProps) {
  const { data: methods } = useSignInMethods();
  if (!methods) return <Loading />;
  const hasCode = methods.sms || methods.whatsapp;
  return (
    <div className="max-w-md space-y-5">
      {hasCode && <OtpForm onWhatsApp={methods.whatsapp} onSignedIn={onSignedIn} initialPhone={initialPhone} />}
      {hasCode && methods.google && <p className="text-muted">or</p>}
      {methods.google && <GoogleLink next={next} onLeave={onLeave} />}
      {!hasCode && !methods.google && (
        <p className="text-lg">
          Signing in is not available at the moment. <TextLink href="/contact">Please contact us</TextLink>
        </p>
      )}
    </div>
  );
}
