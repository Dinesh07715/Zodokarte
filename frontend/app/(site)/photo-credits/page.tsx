import { PageHeader, TextLink } from "@/components/section";
import { PHOTO_CREDITS } from "@/features/catering/photo-credits";
import { pageMetadata } from "@/lib/metadata";

export const metadata = { ...pageMetadata("/photo-credits", "Photo credits", "Who took the example photos on this website, and their licences."), robots: { index: false } };

export default function PhotoCreditsPage() {
  return (
    <>
      <PageHeader title="Photo credits">
        <p>These photos come from Wikimedia Commons and Unsplash. They are examples, not pictures of our own events or food. We cropped them and made them smaller.</p>
      </PageHeader>
      <ul className="container-page max-w-3xl divide-y divide-line pb-20 text-lg">
        {PHOTO_CREDITS.map(({ use, title, author, source, licence, licenceUrl }) => (
          <li key={use} className="py-4">
            <h2 className="font-semibold">{use}</h2>
            <p>
              <TextLink href={source}>{title}</TextLink> by {author}, <TextLink href={licenceUrl}>{licence}</TextLink>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
