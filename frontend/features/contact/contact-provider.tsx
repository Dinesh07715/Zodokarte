"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Settings } from "@/features/settings/api";
import type { Reason } from "./api";

const CallbackDialog = dynamic(() => import("./callback-dialog").then((m) => m.CallbackDialog), { ssr: false });

export type ContactDetails = Pick<Settings, "phone" | "whatsapp" | "hours" | "callbacks">;
interface Contact extends ContactDetails {
  /** `message` starts the form off, for example with what the visitor was about to book. */
  requestCallback: (reason: Reason, message?: string) => void;
}
const ContactContext = createContext<Contact | null>(null);

export function useContact(): Contact {
  const contact = useContext(ContactContext);
  if (!contact) throw new Error("useContact needs a ContactProvider");
  return contact;
}

/** Gives every page the owner's contact details, and one callback form that any button can open. */
export function ContactProvider({ details, children }: { details: ContactDetails; children: ReactNode }) {
  const [topic, setTopic] = useState<{ reason: Reason; message?: string } | null>(null);
  return (
    <ContactContext value={{ ...details, requestCallback: (reason, message) => setTopic({ reason, message }) }}>
      {children}
      {topic && <CallbackDialog initialReason={topic.reason} initialMessage={topic.message} onClose={() => setTopic(null)} />}
    </ContactContext>
  );
}
