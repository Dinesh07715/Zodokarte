import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingArea } from "@/components/loading";
import { PageHeader } from "@/components/section";
import { SignInSkeleton } from "@/components/site-skeletons";
import { CustomerLogin } from "@/features/auth/login-page";

export const metadata: Metadata = { title: "Sign in or create an account", robots: { index: false } };

export default function LoginPage() {
  return (
    <>
      <PageHeader title="Sign in or create an account">
        <p>See your bookings and snack orders, and order faster next time.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <Suspense fallback={<LoadingArea label="the ways to sign in"><SignInSkeleton /></LoadingArea>}>
          <CustomerLogin />
        </Suspense>
      </div>
    </>
  );
}
