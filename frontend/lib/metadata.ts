import type { Metadata } from "next";
import { SITE_NAME } from "./brand";
import type { Image } from "./image";

/** Search engines may follow the links of a page, but do not list it. */
export const UNLISTED = { index: false, follow: true };

/** Title, description, canonical address and social preview for one page. */
export function pageMetadata(path: `/${string}`, title: string, description: string, image?: Image | null): Metadata {
  const images = [image ?? { url: "/share.png", width: 1200, height: 630, alt: "Drawing of South Indian dishes served on a banana leaf" }];
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE_NAME, locale: "en_IN", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
