import type { Metadata, Viewport } from "next";
import { Hind, Young_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { SITE_NAME } from "@/lib/brand";
import { env } from "@/lib/env";
import "./globals.css";

const youngSerif = Young_Serif({ variable: "--font-young-serif", subsets: ["latin"], weight: "400" });
const hind = Hind({ variable: "--font-hind", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  // Phones would offer to call booking and order numbers. Our own phone number is a link anyway.
  formatDetection: { telephone: false },
  robots: { index: env.ALLOW_INDEXING, follow: env.ALLOW_INDEXING },
};

export const viewport: Viewport = { themeColor: "#f8f5ed" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${youngSerif.variable} ${hind.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-4">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
