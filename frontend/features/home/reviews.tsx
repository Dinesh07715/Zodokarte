import { Section } from "@/components/section";
import { getFeaturedReviews } from "./api";

/** Left out until the owner has added a review. */
export async function Reviews() {
  const reviews = await getFeaturedReviews();
  if (reviews.length === 0) return null;
  return (
    <Section title="What our customers say">
      <ul className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
        {reviews.map((review) => (
          <li key={review.id}>
            <figure>
              {review.rating && <p className="text-terracotta">{review.rating} out of 5</p>}
              <blockquote className="mt-1 text-lg">“{review.body}”</blockquote>
              <figcaption className="mt-3 font-semibold">{review.authorName}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}
