"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Settings } from "@/features/settings/api";
import type { Reason } from "./api";

const CallbackDialog = dynamic(() => import("./callback-dialog").then((m) => m.CallbackDialog), { ssr: false });

export type ContactDetails = Pick<Settings, "phone" | "whatsapp" | "hours" | "callbacks">;
interface Contact extends ContactDetails {
  requestCallback: (reason: Reason) => void;
}
const ContactContext = createContext<Contact | null>(null);

export function useContact(): Contact {
  const contact = useContext(ContactContext);
  if (!contact) throw new Error("useContact needs a ContactProvider");
  return contact;
}

/** Gives every page the owner's contact details, and one callback form that any button can open. */
export function ContactProvider({ details, children }: { details: ContactDetails; children: ReactNode }) {
  const [reason, setReason] = useState<Reason | null>(null);
  return (
    <ContactContext value={{ ...details, requestCallback: setReason }}>
      {children}
      {reason && <CallbackDialog initialReason={reason} onClose={() => setReason(null)} />}
    </ContactContext>
  );
}
