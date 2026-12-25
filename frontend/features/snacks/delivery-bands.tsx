import type { DeliveryZone } from "./api";

const distance = ({ minKm, maxKm }: DeliveryZone) =>
  maxKm === null ? `Beyond ${minKm} km` : minKm === 0 ? `Within ${maxKm} km` : `${minKm} to ${maxKm} km`;

const reach = ({ allowedPackaging }: DeliveryZone) => {
  if (allowedPackaging.includes("FRESH")) return "Everything we make, fresh fried snacks included";
  if (allowedPackaging.includes("TRAVEL_SAFE")) return "Dry mixtures, laddus and travel-safe boxes";
  return "Only snacks we can vacuum-pack";
};

/** What can be sent how far, drawn as a road leaving the kitchen. */
export function DeliveryBands({ zones }: { zones: DeliveryZone[] }) {
  return (
    <ol className="grid gap-y-8 md:auto-cols-fr md:grid-flow-col">
      {zones.map((zone) => (
        <li key={zone.name} className="relative border-l-2 border-spice pb-1 pl-6 md:border-t-2 md:border-l-0 md:pt-6 md:pr-8 md:pl-0">
          <span aria-hidden className="absolute top-1 -left-[9px] size-4 rounded-full bg-spice md:-top-[9px] md:left-0" />
          <h3 className="text-xl">{distance(zone)}</h3>
          <p className="mt-1">{reach(zone)}</p>
        </li>
      ))}
    </ol>
  );
}
