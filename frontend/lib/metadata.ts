import type { Metadata } from "next";

/** Title, description, canonical address and social preview for one page. */
export function pageMetadata(path: `/${string}`, title: string, description: string, image?: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: "Zodokarte", locale: "en_IN", type: "website", images: image },
  };
}
