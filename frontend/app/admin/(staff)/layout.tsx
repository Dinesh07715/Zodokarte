import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/form";
import { AdminShell } from "@/features/admin/admin-shell";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="container-page py-16"><Loading /></div>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
