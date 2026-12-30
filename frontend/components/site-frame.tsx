import { Suspense, type ReactNode } from "react";
import { ContactProvider } from "@/features/contact/contact-provider";
import { SignInNote } from "@/features/auth/sign-in-note";
import { getSettings } from "@/features/settings/api";
import { navLinks } from "@/lib/navigation";
import { KeepFresh } from "./keep-fresh";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { WhatsAppButton } from "./whatsapp-button";

/** Header, footer and contact options around every public page. */
export async function SiteFrame({ children }: { children: ReactNode }) {
  const settings = await getSettings();
  const { phone, whatsapp, hours, callbacks } = settings;
  return (
    <ContactProvider details={{ phone, whatsapp, hours, callbacks }}>
      <SiteHeader name={settings.name} logoUrl={settings.logoUrl} links={navLinks(settings)} />
      <SignInNote />
      <Suspense>
        <KeepFresh />
      </Suspense>
      <main id="main" className="grow">
        {children}
      </main>
      <SiteFooter settings={settings} />
      {whatsapp && (
        <aside aria-label="Quick help">
          <WhatsAppButton number={whatsapp} />
        </aside>
      )}
    </ContactProvider>
  );
}
