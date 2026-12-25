import type { Metadata } from "next";

/** Title, description, canonical address and social preview for one page. */
export function pageMetadata(path: `/${string}`, title: string, description: string, image?: string): Metadata {
  const images = [image ?? { url: "/share.png", width: 1200, height: 630, alt: "Andhra dishes served on a banana leaf" }];
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: "Zodokarte", locale: "en_IN", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
