import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingArea } from "@/components/loading";
import { PageHeader, TextLink } from "@/components/section";
import { ButtonBar, Field } from "@/components/skeletons";
import { StaffLogin } from "@/features/auth/login-page";

export const metadata: Metadata = { title: "Staff sign in", robots: { index: false, follow: false } };

export default function StaffLoginPage() {
  return (
    <main id="main" className="grow">
      <PageHeader title="Staff sign in" />
      <div className="container-page pb-20">
        <Suspense fallback={<LoadingArea label="the sign-in form"><div className="max-w-md space-y-5"><Field /><Field /><ButtonBar /></div></LoadingArea>}>
          <StaffLogin />
        </Suspense>
        <p className="mt-10">
          <TextLink href="/">Go to the website</TextLink>
        </p>
      </div>
    </main>
  );
}
