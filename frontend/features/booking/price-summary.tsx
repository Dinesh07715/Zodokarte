import { rupees } from "@/lib/format";
import { hasAdvance, type Price } from "./api";

export function PriceSummary({ price, guestCount }: { price: Price; guestCount: number }) {
  const hasPerPersonExtras = price.pricePerPerson !== price.basePricePerPerson;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
      <dt>
        Menu, {rupees(price.basePricePerPerson)} × {guestCount} guests
      </dt>
      <dd className="text-right">{rupees(Number(price.basePricePerPerson) * guestCount)}</dd>
      {price.lines.map((line, i) => (
        <div key={i} className="contents">
          <dt>
            {line.type === "SWAP" ? `${line.name} instead of ${line.replacedName}` : line.name}
            {line.chargeType === "PER_PERSON" && Number(line.unitPrice) > 0 && `, ${rupees(line.unitPrice)} × ${guestCount}`}
          </dt>
          <dd className="text-right">{Number(line.totalPrice) > 0 ? rupees(line.totalPrice) : "No extra charge"}</dd>
        </div>
      ))}
      {hasPerPersonExtras && (
        <>
          <dt className="text-muted">Price per person with your changes</dt>
          <dd className="text-right text-muted">{rupees(price.pricePerPerson)}</dd>
        </>
      )}
      <dt className="border-t border-line pt-3 text-xl font-semibold">Total</dt>
      <dd className="border-t border-line pt-3 text-right text-xl font-semibold text-terracotta">{rupees(price.totalAmount)}</dd>
      {hasAdvance(price) && (
        <>
          <dt>Advance</dt>
          <dd className="text-right">{rupees(price.advanceAmount)}</dd>
        </>
      )}
    </dl>
  );
}
