import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "@/lib/browser-api";

export const PURPOSES = ["BOOKING_FULL", "BOOKING_ADVANCE", "BOOKING_BALANCE", "ORDER_FULL"] as const;
export const PURPOSE_NAMES: Record<(typeof PURPOSES)[number], string> = { BOOKING_FULL: "Catering, full amount", BOOKING_ADVANCE: "Advance", BOOKING_BALANCE: "Balance", ORDER_FULL: "Snack order" };
export const PAYMENT_STATUSES = ["PENDING", "SUCCEEDED", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"] as const;
export const PAYMENT_STATUS_NAMES: Record<(typeof PAYMENT_STATUSES)[number], string> = {
  PENDING: "Not completed",
  SUCCEEDED: "Paid",
  FAILED: "Failed",
  PARTIALLY_REFUNDED: "Partly refunded",
  REFUNDED: "Refunded",
};

const availability = z.object({ isAvailable: z.boolean(), mode: z.enum(["LIVE", "TEST", "SIMULATED"]), holdMinutes: z.number(), reviewBookingsFirst: z.boolean() });
const due = availability.extend({ purpose: z.enum(PURPOSES).nullable(), amount: z.string().nullable(), deadline: z.string().nullable(), instructions: z.string().nullable().default(null) });
export type Due = z.output<typeof due>;

export const paymentRequest = z.object({
  id: z.string(),
  amount: z.string(),
  deadline: z.string().nullable(),
  razorpay: z.object({ keyId: z.string(), orderId: z.string(), amountInPaise: z.number() }).nullable(),
});
export type PaymentRequest = z.output<typeof paymentRequest>;
export const paymentResult = z.object({ isPaid: z.boolean() });

export const usePaymentStatus = () => useQuery({ queryKey: ["payments", "status"], queryFn: () => request(availability, "GET", "/payments/status"), staleTime: 60_000 });

export const dueKey = (reference: string) => ["payments", "due", reference];
/** `isWaiting`: the customer has paid, but we have not seen the money yet. */
export const useDue = (reference: string, isWaiting: boolean) =>
  useQuery({ queryKey: dueKey(reference), queryFn: () => request(due, "GET", `/payments/due?reference=${encodeURIComponent(reference)}`), refetchInterval: isWaiting ? 5_000 : 60_000 });
