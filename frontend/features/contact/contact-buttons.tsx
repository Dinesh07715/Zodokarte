"use client";

import { Headset, MessageCircle, Phone, PhoneIncoming, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/form";
import { whatsappLink } from "@/lib/format";
import { greeting, type Topic } from "./api";
import { useContact } from "./contact-provider";

/** WhatsApp, a call and a callback. Each appears only if the owner has set it up. */
export function ContactButtons({ reason, reference }: Topic) {
  const { phone, whatsapp, callbacks, requestCallback } = useContact();
  return (
    <div className="flex flex-wrap gap-3">
      {whatsapp && (
        <ButtonLink href={whatsappLink(whatsapp, greeting({ reason, reference }))}>
          <MessageCircle aria-hidden size={20} /> Chat on WhatsApp
        </ButtonLink>
      )}
      {phone && (
        <ButtonLink href={`tel:${phone}`} variant="secondary">
          <Phone aria-hidden size={20} /> Call us
        </ButtonLink>
      )}
      {callbacks.enabled && (
        <Button variant="secondary" className="gap-2" onClick={() => requestCallback(reason)}>
          <PhoneIncoming aria-hidden size={20} /> Request a callback
        </Button>
      )}
    </div>
  );
}

const rowClass = "flex min-h-12 w-full items-center gap-3 rounded-sm py-2 text-left hover:underline";

/** The same three as plain rows, for menus and the footer. */
export function ContactRows({ onChoose }: { onChoose?: () => void }) {
  const { phone, whatsapp, callbacks, requestCallback } = useContact();
  return (
    <ul>
      {whatsapp && (
        <li>
          <a className={rowClass} href={whatsappLink(whatsapp, greeting({ reason: "OTHER" }))} target="_blank" rel="noopener" onClick={onChoose}>
            <MessageCircle aria-hidden size={20} /> WhatsApp
          </a>
        </li>
      )}
      {phone && (
        <li>
          <a className={rowClass} href={`tel:${phone}`} onClick={onChoose}>
            <Phone aria-hidden size={20} /> Call us
          </a>
        </li>
      )}
      {callbacks.enabled && (
        <li>
          <button
            type="button"
            className={rowClass}
            onClick={() => {
              onChoose?.();
              requestCallback("OTHER");
            }}
          >
            <PhoneIncoming aria-hidden size={20} /> Request a callback
          </button>
        </li>
      )}
    </ul>
  );
}

/** In the header of wide screens. Phones have the same rows in their menu. */
export function ContactMenu() {
  const { phone, whatsapp, callbacks } = useContact();
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      button.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen]);
  if (!phone && !whatsapp && !callbacks.enabled) return null;
  return (
    <div ref={root} className="relative hidden lg:block">
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-controls="contact-menu"
        aria-label="Ways to contact us"
        title="Contact us"
        onClick={() => setIsOpen(!isOpen)}
        className="grid size-12 place-items-center rounded-md text-green hover:bg-sand"
      >
        {isOpen ? <X aria-hidden /> : <Headset aria-hidden />}
      </button>
      <div id="contact-menu" hidden={!isOpen} className="absolute top-full right-0 mt-2 w-64 rounded-lg border border-line bg-white px-4 py-2 shadow-lg">
        <ContactRows onChoose={() => setIsOpen(false)} />
      </div>
    </div>
  );
}
