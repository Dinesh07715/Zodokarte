import "server-only";
import type { z } from "zod";
import { env } from "./env";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const isBuild = process.env.NEXT_PHASE === "phase-production-build";
/** Together less than the time Next.js gives a cached function while it builds. */
const PAUSES_MS = [2000, 4000, 8000, 12_000];

/**
 * One push deploys the API and the website together. While the website is built, the API may be restarting:
 * without another try, that one moment would stop the build. Visitors get their answer at once, as before.
 */
async function patiently(send: () => Promise<Response>): Promise<Response> {
  for (const pause of isBuild ? PAUSES_MS : []) {
    const res = await send().catch(() => null);
    if (res && res.status < 500) return res;
    await new Promise((done) => setTimeout(done, pause));
  }
  return send();
}

/**
 * GET from the backend during server rendering, checked against `schema`.
 * Call it from a `use cache` function: every visitor's page is rendered from a few
 * server addresses, so uncached calls would run into the API's rate limit.
 */
export async function apiGet<T extends z.ZodType>(path: `/${string}`, schema: T): Promise<z.output<T>> {
  // `use cache` keeps the result. A second copy kept by fetch would outlive the build and hand old answers to new code.
  const res = await patiently(() => fetch(`${env.API_URL}/api/v1${path}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }));
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? "UNKNOWN", body?.error?.message ?? res.statusText);
  }
  return schema.parse(await res.json());
}
