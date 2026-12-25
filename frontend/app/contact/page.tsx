import { PageHeader, TextLink } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { phoneNumber, whatsappLink } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/contact", "Contact", "Phone, WhatsApp and address of Zodokarte's kitchen in Hyderabad.");

export default async function ContactPage() {
  const { whatsapp, phone, email, instagramUrl, address } = await getSettings();
  const ways = [
    whatsapp && { title: "WhatsApp", text: "The fastest way to reach us.", href: whatsappLink(whatsapp, "Hi Zodokarte! I have a question."), label: "Start a chat" },
    phone && { title: "Phone", href: `tel:${phone}`, label: phoneNumber(phone) },
    email && { title: "Email", href: `mailto:${email}`, label: email },
    instagramUrl && { title: "Instagram", text: "Reels from recent events.", href: instagramUrl, label: "See our Instagram" },
    address && { title: "Kitchen", text: address, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`, label: "Open in Google Maps" },
  ].filter((way) => !!way);
  return (
    <>
      <PageHeader title="Talk to us">
        <p>Planning a very large event, a special diet or a repeat order? Tell us directly.</p>
      </PageHeader>
      <dl className="container-page grid gap-x-12 pb-20 sm:grid-cols-2">
        {ways.map((way) => (
          <div key={way.title} className="border-t border-line py-6">
            <dt className="font-display text-2xl text-green">{way.title}</dt>
            {way.text && <dd className="mt-1 max-w-sm">{way.text}</dd>}
            <dd className="mt-2"><TextLink href={way.href}>{way.label}</TextLink></dd>
          </div>
        ))}
      </dl>
    </>
  );
}
