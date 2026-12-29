"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/form";
import { hasFailed, LoadState } from "@/components/loading";
import { PageHeader, TextLink } from "@/components/section";
import { AccountPhoto } from "@/features/account/profile-photo";
import { ACCOUNT_LINKS } from "@/lib/navigation";
import { useSession } from "./api";
import { SignOutButton } from "./login-page";

interface CustomerOnlyProps {
  path: string;
  /** Shown until we know who is looking. */
  loading: ReactNode;
  /** The part of the page that stays around all of it. */
  frame?: (content: ReactNode) => ReactNode;
  children: ReactNode;
}

const plainFrame = (content: ReactNode) => <div className="container-page py-16">{content}</div>;

/** Sends visitors to sign in and brings them back. The API decides what they may see. */
export function CustomerOnly({ path, loading, frame, children }: CustomerOnlyProps) {
  const router = useRouter();
  const session = useSession();
  const isVisitor = session.data?.user === null;
  useEffect(() => {
    if (isVisitor) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isVisitor, path, router]);
  if (!session.data && hasFailed(session)) return (frame ?? plainFrame)(<LoadState query={session} label="your account" />);
  if (!session.data?.user) return frame ? frame(loading) : loading;
  if (session.data.user.role !== "CUSTOMER") {
    return (
      <PageHeader title="You are signed in as staff">
        <p>
          This page is for customers. <TextLink href="/admin/bookings">Go to the staff pages</TextLink>
        </p>
      </PageHeader>
    );
  }
  return frame ? frame(children) : children;
}

export const AccountNav = ({ current }: { current: string }) => (
  <nav aria-label="Account" className="flex items-center gap-5">
    <AccountPhoto />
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
