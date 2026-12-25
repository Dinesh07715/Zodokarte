import { connection } from "next/server";
import { Suspense } from "react";
import { getPublicSettings } from "@/features/settings/api";

/** Phase 1 holding page. It proves database → API → website; Phase 2 replaces it with the homepage. */
export default function Page() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-5xl text-green sm:text-6xl">Zodokarte</h1>
      <p className="text-xl">Andhra vegetarian catering and snacks from Hyderabad. Our new website is being prepared.</p>
      <Suspense fallback={<p className="min-h-28">Loading details…</p>}>
        <CateringFacts />
      </Suspense>
    </main>
  );
}

async function CateringFacts() {
  await connection(); // Render per request, so a build never needs a running API.
  const settings = await getPublicSettings().catch((error: unknown) => {
    console.error("Could not load public settings", error);
    return null;
  });
  if (!settings) return <p className="min-h-28">Catering details are unavailable right now. Please try again shortly.</p>;

  const facts = [
    ["Starting at", `₹${settings["catering.startingPrice"]} per plate`],
    ["Guests", `${settings["catering.minGuests"]}–${settings["catering.maxGuests"]}`],
    ["Advance notice", `${settings["catering.advanceNoticeHours"]} hours`],
  ];
  return (
    <dl className="grid min-h-28 content-start gap-x-8 gap-y-4 border-t border-charcoal/20 pt-6 sm:grid-cols-3">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-terracotta">{label}</dt>
          <dd className="text-lg font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
