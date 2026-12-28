"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { request } from "@/lib/browser-api";
import { adminPath } from "@/lib/navigation";
import { AdminTitle } from "./admin-shell";
import { adminReviews, useChange } from "./api";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

const KEY = ["admin", "reviews"];

export function ReviewsPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(adminReviews, "GET", "/admin/reviews") });
  const change = useChange(adminReviews, KEY);
  return (
    <div className="max-w-3xl">
      <AdminTitle title="Reviews">
        <p>Customers write a review on the website after their order is delivered. It is shown at once, and you can hide or delete it here. You can also add what a customer told you.</p>
      </AdminTitle>
      <NewReview />
      <LoadState query={query} label="reviews">
        <SimpleRowsSkeleton count={3} />
      </LoadState>
      <ErrorNotice error={change.error} />
      {query.data?.length === 0 && <p className="text-lg">None yet.</p>}
      <ul className="divide-y divide-line">
        {query.data?.map(({ id, orderNumber, ...review }) => (
          <li key={id} className="space-y-3 py-5">
            <blockquote className="text-lg whitespace-pre-line">“{review.body}”</blockquote>
            <p className="text-muted">
              {review.authorName}
              {review.rating && `, ${review.rating} out of 5`}. {review.isShown ? "Shown" : "Hidden"}
              {orderNumber && <>. <TextLink href={adminPath(orderNumber)}>Order {orderNumber}</TextLink></>}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" busy={change.isPending} aria-label={`${review.isShown ? "Hide" : "Show"} the review by ${review.authorName}`} onClick={() => change.mutate({ method: "PUT", path: `/admin/reviews/${id}`, body: { ...review, isShown: !review.isShown } })}>
                {review.isShown ? "Hide" : "Show"}
              </Button>
              <Button variant="danger" busy={change.isPending} aria-label={`Delete the review by ${review.authorName}`} onClick={() => change.mutate({ method: "DELETE", path: `/admin/reviews/${id}` })}>
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewReview() {
  const add = useChange(adminReviews, KEY);
  const empty = { authorName: "", rating: "", body: "", isGenuine: false };
  const [draft, setDraft] = useState(empty);
  return (
    <form
      aria-label="Add a review"
      className="mb-8 grid gap-4 rounded-lg bg-sand p-6 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate({ method: "POST", path: "/admin/reviews", body: { authorName: draft.authorName, body: draft.body, rating: draft.rating ? Number(draft.rating) : null, isShown: true } }, { onSuccess: () => setDraft(empty) });
      }}
    >
      <TextField label="Customer’s name" required maxLength={100} value={draft.authorName} onChange={(e) => setDraft({ ...draft, authorName: e.target.value })} />
      <Select label="Rating, if they gave one" value={draft.rating} onChange={(e) => setDraft({ ...draft, rating: e.target.value })}>
        <option value="">None</option>
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>
            {n} out of 5
          </option>
        ))}
      </Select>
      <div className="space-y-4 sm:col-span-2">
        <TextArea label="What they said" required maxLength={1000} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        <Checkbox label="A customer said this in these words, and agreed to have it on the website" required checked={draft.isGenuine} onChange={(e) => setDraft({ ...draft, isGenuine: e.target.checked })} />
        <Button type="submit" busy={add.isPending}>
          Add review
        </Button>
        <ErrorNotice error={add.error} />
      </div>
    </form>
  );
}
