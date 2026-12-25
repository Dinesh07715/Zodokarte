import { env } from "@/lib/env";

/** Tells search engines where a page stands on the site, from the homepage down. */
export function BreadcrumbData({ trail }: { trail: [name: string, path: string][] }) {
  return (
    <JsonLd
      data={{
        "@type": "BreadcrumbList",
        itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: env.NEXT_PUBLIC_SITE_URL + path })),
      }}
    />
  );
}

/** Structured data for search engines. `<` is escaped so that no value can close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
