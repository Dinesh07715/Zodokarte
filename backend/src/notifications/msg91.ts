import { z } from 'zod';
import type { Env } from '../config/env.js';
import { ProviderRefusal } from './provider-refusal.js';

const answer = z.object({ type: z.string().optional(), message: z.string().optional(), request_id: z.string().optional() });

/** MSG91 reports most problems with status 200 and type "error". Returns its request id. */
async function call(url: URL, init: RequestInit): Promise<string | null> {
  const res = await fetch(url, { ...init, method: 'POST', signal: AbortSignal.timeout(10_000) });
  const { type, message, request_id } = answer.catch({}).parse(await res.json().catch(() => null));
  if (type === 'error' || (res.status >= 400 && res.status < 500 && res.status !== 429)) throw new ProviderRefusal(`MSG91 refused: ${message ?? res.status}`);
  if (!res.ok || type !== 'success') throw new Error(`MSG91 answered ${res.status}`);
  return request_id ?? message ?? null;
}
const digits = (phone: string) => phone.replace(/\D/g, '');

/** Sends our own code, so that only we can check it. */
export async function sendMsg91Otp(env: Env, phone: string, code: string, minutes: number): Promise<void> {
  const url = new URL('https://api.msg91.com/api/v5/otp');
  const query = { template_id: env.MSG91_OTP_TEMPLATE_ID!, mobile: digits(phone), authkey: env.MSG91_AUTH_KEY!, otp: code, otp_length: String(code.length), otp_expiry: String(minutes) };
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  await call(url, {});
}

/** `flowId`: an SMS template approved under India's DLT rules, whose variables have our names. */
export const sendMsg91Flow = (env: Env, flowId: string, phone: string, variables: Record<string, string>) =>
  call(new URL('https://api.msg91.com/api/v5/flow/'), {
    headers: { authkey: env.MSG91_AUTH_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ flow_id: flowId, recipients: [{ mobiles: digits(phone), ...variables }] }),
  });
