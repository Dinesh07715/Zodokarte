import type { Metadata, Viewport } from "next";
import { Hind, Young_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { ContactProvider } from "@/features/contact/contact-provider";
import { getSettings } from "@/features/settings/api";
import { env } from "@/lib/env";
import "./globals.css";

const youngSerif = Young_Serif({ variable: "--font-young-serif", subsets: ["latin"], weight: "400" });
const hind = Hind({ variable: "--font-hind", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: { default: "Zodokarte", template: "%s | Zodokarte" },
  robots: { index: env.ALLOW_INDEXING, follow: env.ALLOW_INDEXING },
};

export const viewport: Viewport = { themeColor: "#f8f5ed" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const settings = await getSettings();
  const { phone, whatsapp, hours, callbacks } = settings;
  return (
    <html lang="en-IN" className={`${youngSerif.variable} ${hind.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Providers>
        <ContactProvider details={{ phone, whatsapp, hours, callbacks }}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-4">
          Skip to content
        </a>
        <SiteHeader name={settings.name} />
        <main id="main" className="grow">
          {children}
        </main>
        <SiteFooter settings={settings} />
        {settings.whatsapp && (
          <aside aria-label="Quick help" className="in-[body:has([data-staff-area])]:hidden">
            <WhatsAppButton number={settings.whatsapp} />
          </aside>
        )}
        </ContactProvider>
        </Providers>
      </body>
    </html>
  );
}
