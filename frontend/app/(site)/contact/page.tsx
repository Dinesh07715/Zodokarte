import { PageHeader, TextLink } from "@/components/section";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { describeHours } from "@/features/contact/hours";
import { getSettings } from "@/features/settings/api";
import { phoneNumber } from "@/lib/format";
import { SITE_NAME } from "@/lib/brand";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/contact", "Contact our kitchen in Hyderabad", `How to reach ${SITE_NAME} in Hyderabad to plan vegetarian catering for an event or to ask about South Indian snacks.`);

export default async function ContactPage() {
  const { phone, email, instagramUrl, address, hours } = await getSettings();
  const ways = [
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
      <div className="container-page pb-12">
        <ContactButtons reason="OTHER" />
      </div>
      <dl className="container-page grid gap-x-12 pb-20 sm:grid-cols-2">
        {ways.map((way) => (
          <div key={way.title} className="border-t border-line py-6">
            <dt className="font-display text-2xl text-green">{way.title}</dt>
            {way.text && <dd className="mt-1 max-w-sm">{way.text}</dd>}
            <dd className="mt-2"><TextLink href={way.href}>{way.label}</TextLink></dd>
          </div>
        ))}
        {hours && (
          <div className="border-t border-line py-6">
            <dt className="font-display text-2xl text-green">When we answer</dt>
            {describeHours(hours).map((line) => (
              <dd key={line} className="mt-1">{line}</dd>
            ))}
          </div>
        )}
      </dl>
    </>
  );
}
