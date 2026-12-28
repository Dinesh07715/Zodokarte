import { Leaf, TriangleAlert } from "lucide-react";
import { Hind } from "next/font/google";
import type { ReactNode } from "react";
import { ONION_NAMES, type Booking } from "./api";

/** Real bold, which the rest of the site does without. Fetched only where this is shown. */
const bold = Hind({ subsets: ["latin"], weight: "700", preload: false });

const Drawing = ({ children }: { children: ReactNode }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-full">
    {children}
  </svg>
);
/** A chilli, and an arrow down. */
const LessSpice = () => (
  <Drawing>
    <path d="M10 6.5c0 6-2.500 10-7.500 13 7 .5 12.500-4.500 12.500-13Z" />
    <path d="M10 6.500c1.500-1.200 3.500-1.200 5 0M12.500 5.500c0-1.500.5-2.500 2-3" />
    <path d="M20 11v9m-2.500-2.500L20 20l2.500-2.500" />
  </Drawing>
);
const Onion = ({ isLeftOut }: { isLeftOut?: boolean }) => (
  <Drawing>
    <path d="M12 7c-2 2-7.500 3-7.500 8 0 4 3.500 6 7.500 6s7.500-2 7.500-6c0-5-5.500-6-7.500-8Z" />
    <path d="M12 7V3m0 4C10 4.500 9 4 7.500 3.500M12 7c2-2.500 3-3 4.500-3.500M12 11c-2.500 2.500-2.500 7 0 10m0-10c2.500 2.500 2.500 7 0 10" />
    {isLeftOut && <path d="M2.500 2.500l19 19" strokeWidth={3} />}
  </Drawing>
);

const AUDIENCES = {
  customer: { text: "Your special food requirements", box: "max-w-2xl border-2", line: "text-sm", icon: "size-6", name: "text-lg" },
  kitchen: { text: "Kitchen: please follow these instructions", box: "max-w-3xl border-4", line: "text-sm sm:text-base", icon: "size-6 sm:size-7", name: "text-lg sm:text-xl" },
};

/** How the food must be cooked, where neither the customer nor the kitchen can miss it. Nothing chosen: nothing shown. */
export function FoodInstructions({ needs, audience }: { needs: Booking["needs"]; audience: keyof typeof AUDIENCES }) {
  const { lessSpice, jainFood, onionPreference } = needs;
  const chosen: { name: string; icon: ReactNode }[] = [
    ...(lessSpice ? [{ name: "Less spice", icon: <LessSpice /> }] : []),
    ...(jainFood ? [{ name: "Jain food", icon: <Leaf aria-hidden className="size-full" /> }] : []),
    ...(onionPreference ? [{ name: ONION_NAMES[onionPreference], icon: <Onion isLeftOut={onionPreference === "WITHOUT_ONIONS"} /> }] : []),
  ];
  if (chosen.length === 0) return null;
  const look = AUDIENCES[audience];
  return (
    <section aria-labelledby="food-instructions" className={`${bold.className} overflow-hidden rounded-lg border-terracotta bg-spice ${look.box}`}>
      <div className="flex items-center gap-2 bg-terracotta px-3 py-2 sm:px-4 text-white">
        <TriangleAlert aria-hidden strokeWidth={2.5} className="size-6 shrink-0" />
        <h2 id="food-instructions" className="font-[inherit] text-lg uppercase sm:text-xl">Important food instructions</h2>
      </div>
      <div className="space-y-2 px-3 py-3 sm:px-4">
        <p className={`uppercase ${look.line}`}>{look.text}</p>
        <ul className="flex flex-wrap gap-2">
          {chosen.map(({ name, icon }) => (
            <li key={name} className="flex items-center gap-2 rounded-md border-2 border-terracotta bg-white px-2.5 py-1.5">
              <span className={`shrink-0 text-terracotta ${look.icon}`}>{icon}</span>
              <strong className={`leading-tight ${look.name}`}>{name}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
