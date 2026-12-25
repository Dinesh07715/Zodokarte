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

/** GET from the backend during server rendering. The response is checked against `schema`. */
export async function apiGet<T extends z.ZodType>(path: `/${string}`, schema: T): Promise<z.output<T>> {
  const res = await fetch(`${env.API_URL}/api/v1${path}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? "UNKNOWN", body?.error?.message ?? res.statusText);
  }
  return schema.parse(await res.json());
}
