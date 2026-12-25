import type { Metadata, Viewport } from "next";
import { Hind, Young_Serif } from "next/font/google";
import { env } from "@/lib/env";
import "./globals.css";

const youngSerif = Young_Serif({ variable: "--font-young-serif", subsets: ["latin"], weight: "400" });
const hind = Hind({ variable: "--font-hind", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: { default: "Zodokarte | Andhra vegetarian catering and snacks", template: "%s | Zodokarte" },
  description: "Home-style Andhra vegetarian catering for events, and snacks to order, from Hyderabad.",
  robots: { index: env.ALLOW_INDEXING, follow: env.ALLOW_INDEXING },
};

export const viewport: Viewport = { themeColor: "#f8f5ed" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${youngSerif.variable} ${hind.variable}`}>
      <body>{children}</body>
    </html>
  );
}
