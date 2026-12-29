"use client";

import { useState } from "react";
import { Button } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { SignInSkeleton } from "@/components/site-skeletons";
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
  /** For pages that only somebody with an account needs. */
  onlySignIn?: boolean;
}

const CHOICES = [
  { name: "Sign in", text: "Use the mobile number or Google account you used before." },
  { name: "Create account", text: "Choose one of these. There is no form and no password." },
];

/** The ways to sign in: Google, or a mobile number, which has its own screens. Each opens the customer's account, or makes one the first time. */
export function CustomerSignIn({ next, onSignedIn, initialPhone, inSteps, onlySignIn }: CustomerSignInProps) {
  const query = useSignInMethods();
  const methods = query.data;
  const [withMobile, setWithMobile] = useState(false);
  const [choice, setChoice] = useState(0);
  if (!methods) {
    return (
      <LoadState query={query} label="the ways to sign in">
        <SignInSkeleton />
      </LoadState>
    );
  }
  const canSend = methods.sms || methods.whatsapp;
  const offersMobile = canSend || (inSteps && methods.google);
  if (inSteps && withMobile && offersMobile) return <OtpForm onSignedIn={onSignedIn} initialPhone={initialPhone} onBack={() => setWithMobile(false)} />;
  return (
    <div className="max-w-md space-y-5">
      {!onlySignIn && (offersMobile || methods.google) && (
        <>
          <div role="group" aria-label="Do you have an account?" className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-white p-1">
            {CHOICES.map(({ name }, i) => (
              <button key={name} type="button" aria-pressed={i === choice} className="min-h-12 rounded-md px-3 font-semibold aria-pressed:bg-green aria-pressed:text-white" onClick={() => setChoice(i)}>
                {name}
              </button>
            ))}
          </div>
          <p>{CHOICES[choice]!.text}</p>
        </>
      )}
      {methods.google && <GoogleLink next={next} />}
      {offersMobile && methods.google && <p className="text-muted">or</p>}
      {offersMobile && !inSteps && <OtpForm onSignedIn={onSignedIn} initialPhone={initialPhone} />}
      {offersMobile && inSteps && <Button onClick={() => setWithMobile(true)}>Continue with mobile number</Button>}
      {!onlySignIn && (offersMobile || methods.google) && <p className="text-muted">Not sure? Either way works: if you have an account we sign you in, and if not we make one.</p>}
      {!canSend && !methods.google && (
        <p className="text-lg">
          Signing in is not available at the moment. <TextLink href="/contact">Please contact us</TextLink>
        </p>
      )}
    </div>
  );
}
