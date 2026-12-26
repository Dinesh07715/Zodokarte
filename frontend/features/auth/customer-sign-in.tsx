"use client";

import { useState } from "react";
import { Button, Loading } from "@/components/form";
import { TextLink } from "@/components/section";
import { useSignInMethods } from "./api";
import { GoogleLink } from "./google-link";
import { OtpForm } from "./otp-form";

interface CustomerSignInProps {
  /** Page to open after Google. With a code the customer stays here, and `onSignedIn` decides. */
  next: string;
  onSignedIn?: () => void;
  initialPhone?: string;
  /**
   * For the sign-in page: the mobile number is always offered, behind a button, and has its own screens. While no code
   * can be sent, they say so. Elsewhere the number is asked for in place, and only while it can be used.
   */
  inSteps?: boolean;
}

/** The ways to sign in: Google, or a mobile number, which has its own screens. Each opens the customer's account, or makes one the first time. */
export function CustomerSignIn({ next, onSignedIn, initialPhone, inSteps }: CustomerSignInProps) {
  const { data: methods } = useSignInMethods();
  const [withMobile, setWithMobile] = useState(false);
  if (!methods) return <Loading />;
  const canSend = methods.sms || methods.whatsapp;
  const offersMobile = canSend || (inSteps && methods.google);
  if (inSteps && withMobile && offersMobile) return <OtpForm onSignedIn={onSignedIn} initialPhone={initialPhone} onBack={() => setWithMobile(false)} />;
  return (
    <div className="max-w-md space-y-5">
      {methods.google && <GoogleLink next={next} />}
      {offersMobile && methods.google && <p className="text-muted">or</p>}
      {offersMobile && !inSteps && <OtpForm onSignedIn={onSignedIn} initialPhone={initialPhone} />}
      {offersMobile && inSteps && <Button onClick={() => setWithMobile(true)}>Continue with mobile number</Button>}
      {!canSend && !methods.google && (
        <p className="text-lg">
          Signing in is not available at the moment. <TextLink href="/contact">Please contact us</TextLink>
        </p>
      )}
    </div>
  );
}
