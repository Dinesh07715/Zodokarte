"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { TextLink } from "@/components/section";
import { FieldsSkeleton } from "@/components/skeletons";
import { useSession } from "@/features/auth/api";
import { request, send } from "@/lib/browser-api";

const openOrders = z.array(z.object({ number: z.string(), name: z.string() }));
type OpenOrder = z.output<typeof openOrders>[number];
const KEY = ["reviews", "open"];

/** For customers whose order has reached them. Others are told how they get here. */
export function WriteReview() {
  const { data } = useSession();
  if (!data) return null;
  if (!data.user) {
    return (
      <div className="space-y-4">
        <p className="text-lg">Did you order from us? Sign in with the same mobile number or Google account.</p>
        <ButtonLink href="/login?next=%2Freviews">Sign in to write a review</ButtonLink>
      </div>
    );
  }
  return data.user.role === "CUSTOMER" ? <ForCustomer name={data.user.name ?? ""} /> : null;
}

function ForCustomer({ name }: { name: string }) {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(openOrders, "GET", "/account/reviews/open") });
  const [isPosted, setIsPosted] = useState(false);
  return (
    <div className="max-w-xl space-y-6">
      {isPosted && (
        <p role="status" className="rounded-lg bg-white p-5 text-lg font-semibold text-green">
          Thank you! Your review is on our website.
        </p>
      )}
      <LoadState query={query} label="your orders">
        <FieldsSkeleton count={3} />
      </LoadState>
      {query.data?.length === 0 && !isPosted && (
        <p className="text-lg">
          You can write a review as soon as your order is delivered. <TextLink href="/track">Track your order</TextLink>
        </p>
      )}
      {query.data?.[0] && <ReviewForm key={query.data[0].number} orders={query.data} name={name} onPosted={() => setIsPosted(true)} />}
    </div>
  );
}

function ReviewForm({ orders, name, onPosted }: { orders: OpenOrder[]; name: string; onPosted: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState({ number: orders[0]!.number, authorName: name, rating: 0, body: "" });
  const post = useMutation({
    mutationFn: () => send("POST", "/account/reviews", draft),
    onSuccess: async () => {
      // If this fails, the review appears within a minute.
      await fetch("/refresh-content", { method: "POST" }).catch(() => null);
      router.refresh();
      onPosted();
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  return (
    <form
      aria-label="Write a review"
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!post.isPending) post.mutate();
      }}
    >
      {orders.length > 1 ? (
        <Select label="Which order?" value={draft.number} onChange={(e) => setDraft({ ...draft, number: e.target.value })}>
          {orders.map((order) => (
            <option key={order.number} value={order.number}>
              {order.name} ({order.number})
            </option>
          ))}
        </Select>
      ) : (
        <p className="text-lg">
          Your order: <strong className="font-semibold">{orders[0]!.name}</strong>
        </p>
      )}
      <fieldset>
        <legend className="mb-1 font-medium">Your stars</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="relative grid size-12 cursor-pointer place-items-center rounded-md text-terracotta has-focus-visible:outline-2">
              <input type="radio" name="rating" required value={n} checked={draft.rating === n} onChange={() => setDraft({ ...draft, rating: n })} className="absolute inset-0 cursor-pointer opacity-0" />
              <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}</span>
              <Star aria-hidden size={32} fill={n <= draft.rating ? "currentColor" : "none"} />
            </label>
          ))}
        </div>
      </fieldset>
      <TextField label="Your name" hint="Others will see it" required maxLength={100} autoComplete="name" value={draft.authorName} onChange={(e) => setDraft({ ...draft, authorName: e.target.value })} />
      <TextArea label="Your review" required maxLength={1000} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
      <p className="text-muted">Everybody who opens our website can read your name, stars and review.</p>
      <Button type="submit" busy={post.isPending}>
        Post review
      </Button>
      <ErrorNotice error={post.error} />
    </form>
  );
}
