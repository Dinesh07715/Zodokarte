"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/form";
import { LoadState } from "@/components/loading";
import { ButtonBar, Card, Lines, Title } from "@/components/skeletons";
import { request, RequestError } from "@/lib/browser-api";
import { dateTime, rupees } from "@/lib/format";
import { KITCHEN } from "@/lib/brand";
import { dueKey, paymentRequest, paymentResult, useDue, type Due, type PaymentRequest } from "./api";
import { openRazorpay } from "./razorpay-window";

const TITLES: Record<NonNullable<Due["purpose"]>, string> = { BOOKING_FULL: "Pay for your booking", BOOKING_ADVANCE: "Pay the advance", BOOKING_BALANCE: "Pay the balance", ORDER_FULL: "Pay for your order" };

interface Props {
  reference: string;
  contact: { name: string; phone: string; email?: string };
  /** The booking or order on screen, which a payment changes. */
  queryKey: unknown[];
  /** Something is still to be paid, so that there will be something to show. */
  isOwed?: boolean;
}

/** What is due now and a way to pay it. The page says "paid" only when the API does. */
export function PaymentPanel({ reference, contact, queryKey, isOwed }: Props) {
  const queryClient = useQueryClient();
  const [simulated, setSimulated] = useState<PaymentRequest | null>(null);
  /** The customer finished paying, but the money is not visible yet. */
  const [isWaiting, setIsWaiting] = useState(false);
  const due = useDue(reference, isWaiting);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: dueKey(reference) }), queryClient.invalidateQueries({ queryKey: ["payments"], exact: true })]);

  const pay = useMutation({
    mutationFn: async () => {
      const opened = await request(paymentRequest, "POST", "/payments", { reference });
      if (!opened.razorpay) {
        setSimulated(opened);
        return true;
      }
      const success = await openRazorpay({ ...opened, razorpay: opened.razorpay }, { name: KITCHEN, description: reference, prefill: { name: contact.name, contact: contact.phone, email: contact.email } });
      // Payment apps do not always bring people back properly, so a closed window is looked into as well.
      if (success) setIsWaiting(true);
      const { isPaid } = await request(paymentResult, "POST", `/payments/${opened.id}/${success ? "confirm" : "check"}`, success ?? undefined);
      if (isPaid) setIsWaiting(false);
      return isPaid || !!success;
    },
    onError: (error) => {
      if (error instanceof RequestError && error.code === "SIGNATURE_INVALID") setIsWaiting(false);
    },
    onSettled: refresh,
  });
  const simulate = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: "SUCCEEDED" | "FAILED" }) => request(paymentResult, "POST", `/payments/${id}/simulate`, { outcome }),
    onSettled: () => {
      setSimulated(null);
      return refresh();
    },
  });

  if (due.error || (isOwed && !due.data)) {
    return (
      <LoadState query={due} label="the payment details">
        <div className="max-w-2xl">
          <Card>
            <Title className="w-56" />
            <Lines />
            <ButtonBar />
          </Card>
        </div>
      </LoadState>
    );
  }
  if (!due.data?.amount || !due.data.purpose) return null;
  const { amount, purpose, deadline, isAvailable, mode } = due.data;
  if (!isAvailable) {
    return (
      <p className="rounded-lg bg-sand p-6 text-lg whitespace-pre-line">
        {purpose === "ORDER_FULL" ? "Nothing has been paid yet." : `${rupees(amount)} is still to be paid.`} {due.data.instructions ?? "We will contact you about the payment."}
      </p>
    );
  }
  return (
    <section aria-labelledby="pay-title" className="max-w-2xl space-y-4 rounded-lg bg-sand p-6">
      <h2 id="pay-title" className="text-2xl text-green">
        {TITLES[purpose]}
      </h2>
      {mode !== "LIVE" && (
        <p className="inline-block rounded-sm bg-spice px-2 py-0.5 font-semibold text-charcoal">{mode === "TEST" ? "Test mode: no real money is taken" : "Development only: simulated payment"}</p>
      )}
      {isWaiting ? (
        <p role="status" className="text-lg">
          We are waiting for your payment to arrive. Please do not pay again: this page updates by itself.
        </p>
      ) : (
        deadline && (
          <p className="text-lg">
            Please pay by <strong className="font-semibold">{dateTime(deadline)}</strong>. After that we can no longer hold this for you.
          </p>
        )
      )}
      {simulated ? (
        <div className="flex flex-wrap gap-3">
          <Button busy={simulate.isPending} onClick={() => simulate.mutate({ id: simulated.id, outcome: "SUCCEEDED" })}>
            Simulate a payment of {rupees(simulated.amount)}
          </Button>
          <Button variant="danger" busy={simulate.isPending} onClick={() => simulate.mutate({ id: simulated.id, outcome: "FAILED" })}>
            Simulate a failure
          </Button>
        </div>
      ) : (
        !isWaiting && (
          <Button busy={pay.isPending} onClick={() => pay.mutate()}>
            Pay {rupees(amount)}
          </Button>
        )
      )}
      {mode !== "SIMULATED" && (
        <p className="flex gap-2 text-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
          UPI, cards and net banking through Razorpay. We never see or keep your card details.
        </p>
      )}
      {simulate.data?.isPaid === false && !simulated && (
        <p role="alert" className="font-medium text-terracotta">
          The payment did not go through. Nothing was charged, and you can try again.
        </p>
      )}
      {pay.data === false && (
        <p role="alert" className="font-medium text-terracotta">
          The payment was not completed, and your booking or order is still here. You can try again. If money has left your account, please wait a few minutes first: we keep looking for it.
        </p>
      )}
      <ErrorNotice error={pay.error ?? simulate.error} />
    </section>
  );
}
