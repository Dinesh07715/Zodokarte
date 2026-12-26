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
  initialPhone?: string;
}

/** Every way to sign in that works at the moment. Each opens the customer's account, or makes one the first time. */
export function CustomerSignIn({ next, onSignedIn, initialPhone }: CustomerSignInProps) {
  const { data: methods } = useSignInMethods();
  if (!methods) return <Loading />;
  const hasCode = methods.sms || methods.whatsapp;
  return (
    <div className="max-w-md space-y-5">
      {methods.google && <GoogleLink next={next} />}
      {hasCode && methods.google && <p className="text-muted">or</p>}
      {hasCode && <OtpForm onSignedIn={onSignedIn} initialPhone={initialPhone} />}
      {!hasCode && !methods.google && (
        <p className="text-lg">
          Signing in is not available at the moment. <TextLink href="/contact">Please contact us</TextLink>
        </p>
      )}
    </div>
  );
}
