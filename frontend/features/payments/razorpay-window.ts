import type { PaymentRequest } from "./api";

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface Options {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  prefill: { name?: string; contact?: string; email?: string };
  theme: { color: string };
  /** Seconds. */
  timeout?: number;
  handler: (success: RazorpaySuccess) => void;
  modal: { ondismiss: () => void };
}
declare global {
  interface Window {
    Razorpay?: new (options: Options) => { open: () => void };
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

/** Razorpay requires its own copy of this file. It is fetched only when someone pays. */
function load(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove(); // So that the next attempt loads it again.
      reject(new Error("The payment window could not be loaded."));
    };
    document.head.append(script);
  });
}

/** Card and bank details go straight to Razorpay; this site never sees them. `null`: the customer closed the window. */
export async function openRazorpay({ razorpay, deadline }: PaymentRequest & { razorpay: NonNullable<PaymentRequest["razorpay"]> }, about: Pick<Options, "name" | "description" | "prefill">): Promise<RazorpaySuccess | null> {
  await load();
  const secondsLeft = deadline ? Math.floor((Date.parse(deadline) - Date.now()) / 1000) : undefined;
  return new Promise((resolve) => {
    new window.Razorpay!({
      ...about,
      key: razorpay.keyId,
      order_id: razorpay.orderId,
      amount: razorpay.amountInPaise,
      currency: "INR",
      theme: { color: "#234D3A" },
      timeout: secondsLeft && Math.max(secondsLeft, 1),
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
}
