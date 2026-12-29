import { BreadcrumbData } from "@/components/json-ld";
import { PageHeader, Section } from "@/components/section";
import { getReviews } from "@/features/home/api";
import { ReviewList } from "@/features/home/reviews";
import { WriteReview } from "@/features/home/write-review";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/reviews", "Customer reviews", `What customers of ${SITE_NAME} in Hyderabad say about our vegetarian catering and snacks.`);

export default async function ReviewsPage() {
  const reviews = await getReviews();
  return (
    <>
      <BreadcrumbData trail={[["Customer reviews", "/reviews"]]} />
      <PageHeader title="Customer reviews">
        <p>{reviews.length > 0 ? "What our customers say about our catering and snacks." : "No reviews yet. Yours can be the first."}</p>
      </PageHeader>
      {reviews.length > 0 && (
        <div className="container-page pb-16">
          <ReviewList reviews={reviews} />
        </div>
      )}
      <Section title="Write a review" tone="sand">
        <WriteReview />
      </Section>
    </>
  );
}
