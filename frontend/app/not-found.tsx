import { ButtonLink } from "@/components/button-link";
import { SiteFrame } from "@/components/site-frame";

export default function NotFound() {
  return (
    <SiteFrame>
      <div className="container-page flex flex-col items-start gap-6 py-24">
        <h1 className="text-4xl text-green">Page not found</h1>
        <p>The address may be mistyped, or the page may have moved.</p>
        <ButtonLink href="/">Go to the homepage</ButtonLink>
      </div>
    </SiteFrame>
  );
}
