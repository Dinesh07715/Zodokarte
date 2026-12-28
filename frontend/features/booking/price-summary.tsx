import { rupees } from "@/lib/format";
import { hasAdvance, type Price } from "./api";

export function PriceSummary({ price, guestCount, isPriceOpen }: { price: Price; guestCount: number; isPriceOpen?: boolean }) {
  const { delivery } = price;
  const hasPerPersonExtras = price.pricePerPerson !== price.basePricePerPerson;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
      <dt>
        {isPriceOpen || Number(price.basePricePerPerson) === 0 ? "Your own menu" : `Menu, ${rupees(price.basePricePerPerson)} × ${guestCount} guests`}
      </dt>
      <dd className="text-right">{isPriceOpen ? "Not set yet" : Number(price.basePricePerPerson) === 0 ? "" : rupees(Number(price.basePricePerPerson) * guestCount)}</dd>
      {price.lines.map((line, i) => (
        <div key={i} className="contents">
          <dt>
            {line.type === "SWAP" ? `${line.name} instead of ${line.replacedName}` : line.name}
            {line.chargeType === "PER_PERSON" && Number(line.unitPrice) > 0 && `, ${rupees(line.unitPrice)} × ${guestCount}`}
          </dt>
          <dd className="text-right">{Number(line.totalPrice) > 0 ? rupees(line.totalPrice) : "No extra charge"}</dd>
        </div>
      ))}
      {hasPerPersonExtras && Number(price.basePricePerPerson) > 0 && (
        <>
          <dt className="text-muted">Price per person with your changes</dt>
          <dd className="text-right text-muted">{rupees(price.pricePerPerson)}</dd>
        </>
      )}
      {delivery && (
        <>
          <dt>
            Delivery{delivery.distanceKm !== null && `, ${delivery.distanceKm} km by road`}
          </dt>
          <dd className="text-right">{delivery.charge === null ? "Not known yet" : Number(delivery.charge) === 0 ? "Free" : rupees(delivery.charge)}</dd>
        </>
      )}
      <dt className="border-t border-line pt-3 text-xl font-semibold">{delivery?.charge === null ? "Total without delivery" : "Total"}</dt>
      <dd className="border-t border-line pt-3 text-right text-xl font-semibold text-terracotta">{isPriceOpen ? "Not set yet" : rupees(price.totalAmount)}</dd>
      {hasAdvance(price) && (
        <>
          <dt>Advance</dt>
          <dd className="text-right">{rupees(price.advanceAmount)}</dd>
        </>
      )}
    </dl>
  );
}
