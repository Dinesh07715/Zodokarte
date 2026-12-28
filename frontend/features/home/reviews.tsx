import { Star } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { Section } from "@/components/section";
import { getFeaturedReviews, type Review } from "./api";

/** The newest reviews, and the way to all of them and to writing one. */
export async function Reviews() {
  const reviews = await getFeaturedReviews();
  return (
    <Section
      title="Customer reviews"
      intro={reviews.length > 0 ? undefined : "Have you eaten our food? Tell us how it was. We show reviews from our customers here."}
      link={reviews.length > 0 ? { href: "/reviews", label: "See all reviews" } : undefined}
    >
      {reviews.length > 0 && <ReviewList reviews={reviews} />}
      <ButtonLink href="/reviews" variant="secondary" className={reviews.length > 0 ? "mt-8" : ""}>
        Write a review
      </ButtonLink>
    </Section>
  );
}

export const ReviewList = ({ reviews }: { reviews: Review[] }) => (
  <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
    {reviews.map((review) => (
      <li key={review.id} className="rounded-lg border border-line bg-white p-6">
        <figure>
          {review.rating && (
            <p className="mb-3 flex gap-1 text-terracotta">
              <span className="sr-only">{review.rating} out of 5</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} aria-hidden size={20} fill={n <= review.rating! ? "currentColor" : "none"} />
              ))}
            </p>
          )}
          <blockquote className="text-lg break-words whitespace-pre-line">“{review.body}”</blockquote>
          <figcaption className="mt-3 font-semibold break-words">{review.authorName}</figcaption>
        </figure>
      </li>
    ))}
  </ul>
);
