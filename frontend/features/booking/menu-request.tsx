import type { ReactNode } from "react";
import { rupees } from "@/lib/format";
import type { Booking } from "./api";
import type { MenuRequestBody } from "./menu-wishes";

/** Wishes, or what was agreed of them. */
export function WishList({ changes, requirements }: MenuRequestBody) {
  return (
    <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere] marker:text-terracotta">
      {changes.map(({ dish, replacement }) => (
        <li key={dish}>
          {replacement === null ? (
            <>
              Remove <strong className="font-semibold">{dish}</strong>
            </>
          ) : (
            <>
              <strong className="font-semibold">{replacement}</strong> instead of {dish}
            </>
          )}
        </li>
      ))}
      {requirements && <li className="whitespace-pre-line">Special requirements: {requirements}</li>}
    </ul>
  );
}

const Column = ({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) => (
  <div className={`min-w-0 rounded-lg border p-5 ${className}`}>
    <h3 className="mb-2 text-xl text-green">{title}</h3>
    {children}
  </div>
);
const Dishes = ({ courses }: { courses: Booking["courses"] }) => (
  <ul className="list-disc pl-5 [overflow-wrap:anywhere] marker:text-terracotta">
    {courses.flatMap((course) => course.dishes.map((dish) => <li key={`${course.name} ${dish}`}>{dish}</li>))}
  </ul>
);

/** The original package, what was asked for and what was decided, side by side. For the customer and for staff. */
export function MenuRequestDetails({ booking, title, children }: { booking: Booking; title: string; children?: ReactNode }) {
  const { menuRequest: request, courses, price } = booking;
  if (!request) return null;
  const { asked, agreed } = request;
  const hasAgreed = agreed && (agreed.changes.length > 0 || agreed.requirements);
  return (
    <section aria-labelledby="menu-request" className="space-y-4">
      <h2 id="menu-request" className="text-2xl text-green">{title}</h2>
      {children}
      <div className={`grid items-start gap-4 md:grid-cols-2 ${agreed ? "lg:grid-cols-3" : ""}`}>
        <Column title={request.isOwn ? "Dishes chosen" : "Original package"} className="border-line bg-white">
          {!request.isOwn && (
            <p className="mb-2">
              {booking.menuName}, {rupees(price.basePricePerPerson)} per person
            </p>
          )}
          <Dishes courses={request.package} />
        </Column>
        {(asked.changes.length > 0 || asked.requirements) && (
          <Column title={request.isOwn ? "Special requirements" : "Requested changes"} className="border-spice bg-white">
            {request.isOwn ? <p className="whitespace-pre-line [overflow-wrap:anywhere]">{asked.requirements}</p> : <WishList {...asked} />}
          </Column>
        )}
        {agreed && (
          <Column title="Final approved menu" className="border-2 border-green bg-white md:col-span-2 lg:col-span-1">
            <Dishes courses={courses} />
            {hasAgreed ? (
              <div className="mt-3 border-t border-line pt-3">
                <p className="font-semibold">Changes approved</p>
                <WishList {...agreed} />
              </div>
            ) : (
              <p className="mt-3">{request.isOwn ? "All dishes as chosen." : "The dishes stay as they are in the package."}</p>
            )}
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-line pt-3">
              {request.charges.map((charge, i) => (
                <div key={i} className="contents">
                  <dt>{charge.name}</dt>
                  <dd className="text-right">{Number(charge.price) > 0 ? `+${rupees(charge.price)}${charge.chargeType === "PER_PERSON" ? " per person" : ""}` : "No extra charge"}</dd>
                </div>
              ))}
              {request.charges.length === 0 && <dt className="col-span-2">No extra charge for your changes.</dt>}
              <dt className="text-lg font-semibold">{price.delivery?.charge === null ? "Final price without delivery" : "Final price"}</dt>
              <dd className="text-right text-lg font-semibold text-terracotta">{rupees(price.totalAmount)}</dd>
            </dl>
          </Column>
        )}
      </div>
      {request.note && (
        <p className="border-l-4 border-green pl-4 whitespace-pre-line">
          <strong className="font-semibold">Message from us:</strong> {request.note}
        </p>
      )}
    </section>
  );
}
