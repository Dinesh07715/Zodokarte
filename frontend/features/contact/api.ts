import { z } from "zod";
import { isBookingNumber } from "@/lib/navigation";
import { KITCHEN } from "@/lib/brand";

export const REASONS = ["CATERING", "SNACKS", "EXISTING_ORDER", "OTHER"] as const;
export type Reason = (typeof REASONS)[number];
export const REASON_NAMES: Record<Reason, string> = { CATERING: "Catering", SNACKS: "Snacks", EXISTING_ORDER: "Existing order", OTHER: "Something else" };

export const callback = z.object({ name: z.string(), phone: z.string(), reason: z.enum(REASONS), preferredAt: z.string() });

/** What the visitor is looking at, so that the first message already says it. */
export interface Topic {
  reason: Reason;
  /** Booking or order number. */
  reference?: string;
}

const GREETINGS: Record<Reason, string> = {
  CATERING: "Hi! I have a question about catering.",
  SNACKS: "Hi! I have a question about your snacks.",
  EXISTING_ORDER: "Hi! I have a question about my order.",
  OTHER: `Hi ${KITCHEN}! I have a question.`,
};
export const greeting = ({ reason, reference }: Topic) => (reference ? `Hi! I have a question about my ${isBookingNumber(reference) ? "booking" : "order"} ${reference}.` : GREETINGS[reason]);
