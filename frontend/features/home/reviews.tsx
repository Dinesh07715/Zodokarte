import { Star } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { Section } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { whatsappLink } from "@/lib/format";
import { getFeaturedReviews } from "./api";

const MESSAGE = "Hi! Here is my review. You may show it on your website.\nMy name: \nStars out of 5: \nMy review: ";

/** What customers said, and a way to say something. The owner adds what arrives on WhatsApp in the admin pages. */
export async function Reviews() {
  const [reviews, { whatsapp }] = await Promise.all([getFeaturedReviews(), getSettings()]);
  if (reviews.length === 0 && !whatsapp) return null;
  return (
    <Section title="Customer reviews" intro={reviews.length > 0 ? undefined : "Have you eaten our food? Tell us how it was. We show reviews from our customers here."}>
      {reviews.length > 0 && (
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
                <blockquote className="text-lg whitespace-pre-line">“{review.body}”</blockquote>
                <figcaption className="mt-3 font-semibold">{review.authorName}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
      {whatsapp && (
        <ButtonLink href={whatsappLink(whatsapp, MESSAGE)} variant="secondary" className={reviews.length > 0 ? "mt-8" : ""}>
          Write a review on WhatsApp
        </ButtonLink>
      )}
    </Section>
  );
}
