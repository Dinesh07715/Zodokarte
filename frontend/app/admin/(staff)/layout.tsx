import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/form";
import { AdminShell } from "@/features/admin/admin-shell";
import { getSettings } from "@/features/settings/api";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { name } = await getSettings();
  return (
    <Suspense fallback={<main id="main" className="container-page py-16"><Loading /></main>}>
      <AdminShell name={name}>{children}</AdminShell>
    </Suspense>
  );
}
