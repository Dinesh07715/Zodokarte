"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button, ErrorNotice, Loading } from "@/components/form";
import { PageHeader, TextLink } from "@/components/section";
import { ACCOUNT_LINKS } from "@/lib/navigation";
import { useSession } from "./api";
import { SignOutButton } from "./login-page";

/** Sends visitors to sign in and brings them back. The API decides what they may see. */
export function CustomerOnly({ path, children }: { path: string; children: ReactNode }) {
  const router = useRouter();
  const session = useSession();
  const isVisitor = session.data?.user === null;
  useEffect(() => {
    if (isVisitor) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isVisitor, path, router]);
  if (session.error) return <div className="container-page py-16"><ErrorNotice error={session.error} /></div>;
  if (!session.data?.user) return <div className="container-page py-16"><Loading /></div>;
  if (session.data.user.role !== "CUSTOMER") {
    return (
      <PageHeader title="You are signed in as staff">
        <p>
          This page is for customers. <TextLink href="/admin/bookings">Go to the staff pages</TextLink>
        </p>
      </PageHeader>
    );
  }
  return children;
}

export const AccountNav = ({ current }: { current: string }) => (
  <nav aria-label="Account">
    <ul className="flex flex-wrap gap-x-6">
      {ACCOUNT_LINKS.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} aria-current={href === current ? "page" : undefined} className="block border-b-2 border-transparent py-2 hover:text-terracotta aria-[current=page]:border-terracotta aria-[current=page]:font-semibold">
            {label}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

/** Shown with "not found": the usual reason is another mobile number. */
export const OtherNumberHint = () => (
  <div className="space-y-4">
    <p className="text-lg">If you ordered with another mobile number or Google account, sign out and sign in with that one. Otherwise, please check the number.</p>
    <SignOutButton to="/" />
  </div>
);

/** Asks once more before cancelling. */
export function CancelButton({ label, question, busy, onConfirm }: { label: string; question: string; busy: boolean; onConfirm: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) {
    return (
      <Button variant="danger" onClick={() => setIsAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <>
      <p>{question}</p>
      <Button variant="danger" busy={busy} onClick={onConfirm}>
        Yes, cancel it
      </Button>
      <Button variant="secondary" onClick={() => setIsAsking(false)}>
        Keep it
      </Button>
    </>
  );
}
