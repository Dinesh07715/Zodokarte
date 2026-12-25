import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/form";
import { PageHeader } from "@/components/section";
import { StaffLogin } from "@/features/auth/login-page";

export const metadata: Metadata = { title: "Staff sign in", robots: { index: false, follow: false } };

export default function StaffLoginPage() {
  return (
    <>
      <PageHeader title="Staff sign in" />
      <div className="container-page pb-20">
        <Suspense fallback={<Loading />}>
          <StaffLogin />
        </Suspense>
      </div>
    </>
  );
}
