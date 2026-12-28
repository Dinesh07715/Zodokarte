import { revalidateTag } from "next/cache";
import { env } from "@/lib/env";

const CONTENT_TAGS = ["settings", "menus", "daily-menu", "products", "delivery-zones", "reviews"];

/** Called after a change, so that visitors see it at once. Staff may refresh everything, a customer only the reviews: the API says who is asking. */
export async function POST(request: Request) {
  const cookie = request.headers.get("cookie");
  if (!cookie) return new Response(null, { status: 401 });
  const res = await fetch(`${env.API_URL}/api/v1/auth/session`, { headers: { cookie }, cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!res?.ok) return new Response(null, { status: 503 });
  const { user } = (await res.json()) as { user: { role: string } | null };
  if (!user) return new Response(null, { status: 403 });
  for (const tag of user.role === "CUSTOMER" ? ["reviews"] : CONTENT_TAGS) revalidateTag(tag, { expire: 0 });
  return new Response(null, { status: 204 });
}
