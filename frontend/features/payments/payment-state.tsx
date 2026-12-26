interface Paid {
  isCancelled: boolean;
  totalAmount: string;
  /** Snack orders have none. */
  advanceAmount?: string;
  amountPaid?: string;
}

/** Apart from how far the booking or order has got. Counts only money the API says has arrived. */
export function paymentStatus({ isCancelled, totalAmount, advanceAmount, amountPaid }: Paid): string {
  const paid = Number(amountPaid);
  if (paid === 0) return isCancelled ? "Nothing to pay" : "Not paid yet";
  if (isCancelled) return "Paid before the cancellation";
  if (paid >= Number(totalAmount)) return "Paid in full";
  return advanceAmount && paid >= Number(advanceAmount) ? "Advance paid" : "Partly paid";
}

export const PaymentState = (paid: Paid) => paid.amountPaid !== undefined && <p>{paymentStatus(paid)}</p>;
