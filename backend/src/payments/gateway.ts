import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { Prisma, type PaymentProvider } from '../generated/prisma/client.js';

/** One attempt to pay, as the provider reports it. Never contains card details. */
export interface Charge {
  ref: string;
  /** The provider's id of what we asked for: Payment.providerOrderId. */
  orderRef: string;
  amount: Prisma.Decimal;
  /** PENDING: the bank has approved, but the money is not ours until it is captured. */
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  method: string | null;
  failure: string | null;
}
export interface RefundReport {
  ref: string;
  chargeRef: string;
  amount: Prisma.Decimal;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  /** Our own id, when we asked for the refund. */
  transactionId: string | null;
}

/** The provider said no. Any other error means that we do not know what happened. */
export class GatewayRefusal extends Error {}

export interface PaymentGateway {
  readonly provider: Exclude<PaymentProvider, 'OFFLINE'>;
  /** Asks for an amount and returns the provider's id for it. */
  request(paymentId: string, amount: Prisma.Decimal): Promise<string>;
  charges(orderRef: string): Promise<Charge[]>;
  capture(charge: Charge): Promise<Charge>;
  /** Safe to repeat with the same transaction id. */
  refund(chargeRef: string, amount: Prisma.Decimal, transactionId: string): Promise<RefundReport>;
  findRefund(ref: string): Promise<RefundReport>;
}
export const GATEWAY = Symbol('GATEWAY');

export const toPaise = (amount: Prisma.Decimal) => amount.mul(100).toNumber();
const fromPaise = (paise: number) => new Prisma.Decimal(paise).div(100);

const paymentEntity = z
  .object({
    id: z.string(),
    order_id: z.string().nullable(),
    amount: z.int(),
    currency: z.string(),
    status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
    method: z.string().nullish(),
    error_description: z.string().nullish(),
  })
  .transform(
    (p): Charge => ({
      ref: p.id,
      orderRef: p.order_id ?? '',
      amount: fromPaise(p.currency === 'INR' ? p.amount : 0),
      // A refunded payment was received first; its refunds are counted on their own.
      status: p.status === 'captured' || p.status === 'refunded' ? 'SUCCEEDED' : p.status === 'failed' ? 'FAILED' : 'PENDING',
      method: p.method ?? null,
      failure: p.error_description ?? null,
    }),
  );
const refundEntity = z
  .object({
    id: z.string(),
    payment_id: z.string(),
    amount: z.int(),
    status: z.enum(['pending', 'processed', 'failed']),
    // Razorpay sends [] when there are none.
    notes: z.union([z.object({ transactionId: z.string().optional() }), z.array(z.unknown())]).nullish(),
  })
  .transform(
    (r): RefundReport => ({
      ref: r.id,
      chargeRef: r.payment_id,
      amount: fromPaise(r.amount),
      status: r.status === 'processed' ? 'SUCCEEDED' : r.status === 'failed' ? 'FAILED' : 'PENDING',
      transactionId: (r.notes && !Array.isArray(r.notes) && r.notes.transactionId) || null,
    }),
  );
const webhookBody = z.object({
  event: z.string(),
  payload: z.object({ payment: z.object({ entity: paymentEntity }).optional(), refund: z.object({ entity: refundEntity }).optional() }),
});
export const parseWebhook = (body: unknown) => {
  const { event, payload } = webhookBody.parse(body);
  // A refund event carries its payment too; only the refund is news.
  return { event, refund: payload.refund?.entity, charge: payload.refund ? undefined : payload.payment?.entity };
};

function signatureMatches(text: string | Buffer, secret: string | undefined, signature: string): boolean {
  if (!secret) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(text).digest('hex'));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
/** Proves that Razorpay's own window reported this payment for this order. */
export const isCheckoutSignature = (env: Env, orderRef: string, chargeRef: string, signature: string) =>
  signatureMatches(`${orderRef}|${chargeRef}`, env.RAZORPAY_KEY_SECRET, signature);
export const isWebhookSignature = (env: Env, rawBody: Buffer, signature: string) => signatureMatches(rawBody, env.RAZORPAY_WEBHOOK_SECRET, signature);

export class RazorpayGateway implements PaymentGateway {
  readonly provider = 'RAZORPAY';
  constructor(private readonly env: Env) {}

  async request(paymentId: string, amount: Prisma.Decimal): Promise<string> {
    const order = await this.call('POST', '/orders', { amount: toPaise(amount), currency: 'INR', receipt: paymentId });
    return z.object({ id: z.string() }).parse(order).id;
  }
  async charges(orderRef: string): Promise<Charge[]> {
    return z.object({ items: z.array(paymentEntity) }).parse(await this.call('GET', `/orders/${encodeURIComponent(orderRef)}/payments`)).items;
  }
  async capture({ ref, amount }: Charge): Promise<Charge> {
    return paymentEntity.parse(await this.call('POST', `/payments/${encodeURIComponent(ref)}/capture`, { amount: toPaise(amount), currency: 'INR' }));
  }
  async refund(chargeRef: string, amount: Prisma.Decimal, transactionId: string): Promise<RefundReport> {
    const body = { amount: toPaise(amount), notes: { transactionId } };
    return refundEntity.parse(await this.call('POST', `/payments/${encodeURIComponent(chargeRef)}/refund`, body, { 'X-Refund-Idempotency': transactionId }));
  }
  async findRefund(ref: string): Promise<RefundReport> {
    return refundEntity.parse(await this.call('GET', `/refunds/${encodeURIComponent(ref)}`));
  }

  private async call(method: 'GET' | 'POST', path: string, body?: object, headers?: Record<string, string>): Promise<unknown> {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.env.RAZORPAY_KEY_ID}:${this.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        ...(body && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return res.json();
    const answer = z.object({ error: z.object({ description: z.string() }) }).safeParse(await res.json().catch(() => null));
    const message = `Razorpay answered ${res.status}: ${answer.data?.error.description ?? 'no reason given'}`;
    // Wrong keys, too many requests and "still working on it" say nothing about the payment itself.
    throw [400, 404, 422].includes(res.status) ? new GatewayRefusal(message) : new Error(message);
  }
}

/** Development only: env.ts refuses it in production. No money moves. */
export class MockGateway implements PaymentGateway {
  readonly provider = 'MOCK';
  request = (paymentId: string) => Promise.resolve(`mock_order_${paymentId}`);
  charges = () => Promise.resolve([]);
  capture = (charge: Charge) => Promise.resolve(charge);
  refund = (chargeRef: string, amount: Prisma.Decimal, transactionId: string): Promise<RefundReport> =>
    Promise.resolve({ ref: `mock_refund_${randomUUID()}`, chargeRef, amount, status: 'SUCCEEDED', transactionId });
  findRefund = (): Promise<RefundReport> => Promise.reject(new Error('Mock refunds are never pending'));
}
