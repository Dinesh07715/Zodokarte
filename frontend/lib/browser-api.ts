import type { z } from "zod";

interface ErrorBody {
  error?: { code: string; message: string; details?: { field: string; messages: string[] }[] };
}

/** The API refused a request. `message` is written for the person using the site. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: { field: string; messages: string[] }[] = [],
  ) {
    super(message);
    this.name = "RequestError";
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Calls the API from the browser. The session travels in an HTTP-only cookie that this code cannot read. */
export async function send(method: Method, path: `/${string}`, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      // A copy the browser kept may be damaged, or no longer true.
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new RequestError(0, "NETWORK", "We could not reach the kitchen's system. Check your connection and try again.");
  }
  if (res.status === 204) return null;
  const json = (await res.json().catch(() => null)) as unknown;
  if (res.ok) return json;
  const error = (json as ErrorBody | null)?.error;
  // 503 comes with an explanation of what is unavailable. Other failures of ours have nothing useful to say.
  if (!error || (res.status >= 500 && res.status !== 503)) throw new RequestError(res.status, error?.code ?? "UNKNOWN", "Something went wrong on our side. Please try again.");
  throw new RequestError(res.status, error.code, error.message, error.details);
}

export async function request<T extends z.ZodType>(schema: T, method: Method, path: `/${string}`, body?: unknown): Promise<z.output<T>> {
  return schema.parse(await send(method, path, body));
}

/** Everything the API said, including what is wrong with which field. */
export function errorText(error: unknown): string {
  if (!(error instanceof RequestError)) return "Something went wrong. Please try again.";
  return [error.message, ...error.details.flatMap((d) => d.messages)].join(" ");
}
