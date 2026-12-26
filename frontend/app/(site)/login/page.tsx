import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/form";
import { PageHeader } from "@/components/section";
import { CustomerLogin } from "@/features/auth/login-page";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <>
      <PageHeader title="Sign in">
        <p>Sign in to see your bookings and snack orders. New here? Your account is made for you, with no form to fill in and no password.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <Suspense fallback={<Loading />}>
          <CustomerLogin />
        </Suspense>
      </div>
    </>
  );
}
