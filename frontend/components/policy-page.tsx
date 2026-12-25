import { PageHeader, TextLink } from "./section";

/** Shows the owner's approved text, or says plainly that there is none yet. */
export function PolicyPage({ title, text }: { title: string; text: string | null }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="container-page pb-20">
        <div className="max-w-2xl space-y-4 text-lg">
          {text ? (
            text.split(/\n\s*\n/).map((block, i) =>
              block.startsWith("## ") ? <h2 key={i} className="pt-4 text-2xl text-green">{block.slice(3)}</h2> : <p key={i} className="whitespace-pre-line">{block}</p>,
            )
          ) : (
            <p>
              We have not published this policy yet. For any question about it, please <TextLink href="/contact">contact us</TextLink>.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
