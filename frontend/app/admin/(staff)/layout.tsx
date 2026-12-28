import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminShell, EmptyFrame } from "@/features/admin/admin-shell";
import { getSettings } from "@/features/settings/api";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { name } = await getSettings();
  return (
    <Suspense fallback={<EmptyFrame name={name} />}>
      <AdminShell name={name}>{children}</AdminShell>
    </Suspense>
  );
}
