"use client";

import { Pause, Play, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/form";
import type { Offer } from "@/features/settings/schemas";

const SEEN = "offers-seen";
/** Enough copies to fill a wide screen, so that the line never shows a gap. */
const LINE_LENGTH = 160;
const LINKS = { "/catering": "See catering", "/snacks": "See snacks" };

/** The owner's offers: a line that scrolls by, and once in each visit a window in front of the page. */
export function Offers({ offers }: { offers: Offer[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const ids = offers.map(({ id }) => id).join();
  useEffect(() => {
    if (!ids) return;
    try {
      if (sessionStorage.getItem(SEEN) === ids) return;
      sessionStorage.setItem(SEEN, ids);
    } catch {
      return; // Without storage it would come back on every page.
    }
    const timer = setTimeout(() => setIsOpen(true), 600);
    return () => clearTimeout(timer);
  }, [ids]);
  if (offers.length === 0) return null;

  const line = offers.map(({ title, text }) => [title, text].filter(Boolean).join(": "));
  const copies = Math.max(1, Math.ceil(LINE_LENGTH / line.join("").length));
  return (
    <>
      <section aria-label="Offers" className="bg-terracotta text-white [&_:focus-visible]:outline-white">
        <div className="flex items-center">
          <div className="min-w-0 grow overflow-hidden">
            <div className={`flex w-max motion-reduce:w-auto motion-safe:animate-offers hover:[animation-play-state:paused] ${isPaused ? "[animation-play-state:paused]" : ""}`}>
              {/* The second half follows the first without a seam. Only the first copy is read out. */}
              {Array.from({ length: copies * 2 }, (_, i) => (
                <ul key={i} aria-hidden={i > 0 || undefined} className={`flex shrink-0 motion-reduce:shrink motion-reduce:flex-wrap ${i > 0 ? "motion-reduce:hidden" : ""}`}>
                  {line.map((text, j) => (
                    <li key={j} className="px-8 py-3 font-medium whitespace-nowrap motion-reduce:whitespace-normal">
                      {text}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
          <button type="button" aria-label={isPaused ? "Move the offers again" : "Stop the moving offers"} onClick={() => setIsPaused(!isPaused)} className="grid size-12 shrink-0 cursor-pointer place-items-center motion-reduce:hidden">
            {isPaused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
          </button>
          <button type="button" onClick={() => setIsOpen(true)} className="min-h-12 shrink-0 cursor-pointer px-4 font-semibold underline underline-offset-4">
            See offers
          </button>
        </div>
      </section>
      {isOpen && <OffersDialog offers={offers} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function OffersDialog({ offers, onClose }: { offers: Offer[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // The browser keeps focus inside, closes on Escape and returns focus afterwards.
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      // The page behind it.
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg bg-cream p-0 text-charcoal backdrop:bg-charcoal/60"
    >
      <div className="p-5 sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-2xl text-green">{offers.length === 1 ? "Offer for you" : "Offers for you"}</h2>
          <button type="button" aria-label="Close offers" onClick={() => dialog.current?.close()} className="grid size-12 cursor-pointer place-items-center rounded-md text-green hover:bg-sand">
            <X aria-hidden />
          </button>
        </div>
        <ul className="space-y-6">
          {offers.map(({ id, title, text, imageUrl, link }) => (
            <li key={id} className="overflow-hidden rounded-lg border border-line bg-white">
              {imageUrl && (
                <div className="relative aspect-[16/9] bg-sand">
                  {/* An offer is often a poster with words on it, so nothing is cut off. */}
                  <Image src={imageUrl} alt="" fill sizes="(min-width: 640px) 460px, 100vw" className="object-contain" />
                </div>
              )}
              <div className="space-y-3 p-5">
                <h3 className="text-xl text-green">{title}</h3>
                {text && <p className="whitespace-pre-line">{text}</p>}
                {link && <ButtonLink href={link}>{LINKS[link]}</ButtonLink>}
              </div>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="mt-6 w-full" onClick={() => dialog.current?.close()}>
          Continue to the website
        </Button>
      </div>
    </dialog>
  );
}
