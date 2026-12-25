import { MessageCircle } from "lucide-react";
import { whatsappLink } from "@/lib/format";

/** Always-visible shortcut. The footer leaves room beneath its last line for it. */
export function WhatsAppButton({ number }: { number: string }) {
  return (
    <a
      href={whatsappLink(number, "Hi! I need some help on the Zodokarte website.")}
      target="_blank"
      rel="noopener"
      className="fixed right-4 bottom-4 z-10 flex size-13 items-center justify-center gap-2 rounded-full sm:h-12 sm:w-auto border border-cream/40 bg-green sm:px-5 font-semibold text-white shadow-lg hover:bg-charcoal"
    >
      <MessageCircle aria-hidden size={20} />
      <span className="sr-only sm:not-sr-only">WhatsApp us</span>
    </a>
  );
}
