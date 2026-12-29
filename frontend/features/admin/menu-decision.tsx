"use client";

import { useState } from "react";
import { Button, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import type { Booking } from "@/features/booking/api";
import { DishChoices } from "@/features/booking/dish-choices";
import { MenuRequestDetails } from "@/features/booking/menu-request";
import { toChanges, toMenuRequest, unfinished } from "@/features/booking/menu-wishes";
import { rupees } from "@/lib/format";
import { useMayChange } from "./api";

type Charge = NonNullable<Booking["menuRequest"]>["charges"][number];
interface DecisionProps {
  booking: Booking;
  busy: boolean;
  error: unknown;
  onDecide: (body: object, done: () => void) => void;
}

const TITLES = { PENDING: "Menu changes to approve", APPROVED: "Menu changes: approved", REJECTED: "Menu changes: rejected" };

const OWN_TITLES: Partial<typeof TITLES> = { PENDING: "Own menu: set the price", APPROVED: "Own menu: approved" };
/** Staff only have to enter the amount. */
const OWN_PRICE: Charge = { name: "Your menu", chargeType: "PER_PERSON", price: "" };

/** The changes a customer asked for, with the decision while it can still be taken. */
export function MenuDecision({ booking, ...props }: DecisionProps) {
  const mayChange = useMayChange();
  const [isEditing, setIsEditing] = useState(false);
  const request = booking.menuRequest;
  if (!request) return null;
  const { isOwn } = request;
  const isOpen = mayChange && booking.status === "PENDING";
  return (
    <div className="mb-10 space-y-6">
      <MenuRequestDetails booking={booking} title={(isOwn && OWN_TITLES[request.state]) || TITLES[request.state]}>
        {isOpen && request.state === "PENDING" && <p>{isOwn ? "The customer chose these dishes one by one. Set the price first." : "Decide on this first."} After that you can ask for payment or confirm the booking.</p>}
      </MenuRequestDetails>
      {isOpen && (request.state === "PENDING" || isEditing) && <DecisionForm key={request.decidedAt} booking={booking} request={request} {...props} onDecide={(body) => props.onDecide(body, () => setIsEditing(false))} />}
      {isOpen && request.state !== "PENDING" && !isEditing && (
        <Button variant="secondary" onClick={() => setIsEditing(true)}>
          Change this decision
        </Button>
      )}
    </div>
  );
}

const isAmount = (text: string) => /^\d{1,8}(\.\d{1,2})?$/.test(text.trim());

function DecisionForm({ booking, request, busy, error, onDecide }: Omit<DecisionProps, "onDecide"> & { request: NonNullable<Booking["menuRequest"]>; onDecide: (body: object) => void }) {
  const [wishes, setWishes] = useState(() => {
    const { changes, requirements } = request.agreed ?? request.asked;
    return { changes: toChanges(changes), requirements: requirements ?? "" };
  });
  const [charges, setCharges] = useState<Charge[]>(request.isOwn && request.charges.length === 0 ? [OWN_PRICE] : request.charges);
  const [note, setNote] = useState(request.note ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const cost = (list: Charge[]) => list.reduce((sum, { price, chargeType }) => sum + (isAmount(price) ? Number(price) * (chargeType === "FLAT" ? 1 : booking.guestCount) : 0), 0);
  const total = Number(booking.totalAmount) - cost(request.charges) + cost(charges);
  const setCharge = (at: number, part: Partial<Charge>) => setCharges(charges.map((charge, i) => (i === at ? { ...charge, ...part } : charge)));

  const approve = () => {
    const missing = unfinished(wishes)[0];
    if (missing) return setProblem(`Write what is served instead of ${missing}.`);
    if (charges.some(({ name, price }) => !name.trim() || !isAmount(price))) return setProblem("Give every charge a name and an amount in rupees, such as 15 or 15.50.");
    if (request.isOwn && cost(charges) === 0) return setProblem("Set the price of this menu.");
    setProblem(null);
    onDecide({ decision: "APPROVED", ...(toMenuRequest(wishes) ?? { changes: [] }), charges: charges.map((charge) => ({ ...charge, price: charge.price.trim() })), note });
  };
  const reject = () => {
    if (!note.trim()) return setProblem("Tell the customer why the changes are not possible.");
    setProblem(null);
    onDecide({ decision: "REJECTED", changes: [], charges: [], note });
  };
  return (
    <form
      aria-label="Your decision"
      className="space-y-6 rounded-lg bg-sand p-6"
      noValidate
      // What was missing may have just been filled in.
      onChange={() => setProblem(null)}
      onSubmit={(event) => {
        event.preventDefault();
        approve();
      }}
    >
      <div>
        <h3 className="text-2xl text-green">Your decision</h3>
        <p>It starts with what the customer asked for. Change anything before you approve.</p>
      </div>
      <DishChoices courses={request.package} changes={wishes.changes} onChange={(changes) => setWishes({ ...wishes, changes })} isChecked={problem !== null} />
      <TextArea label="Special requirements you agree to" rows={3} maxLength={1000} value={wishes.requirements} onChange={(e) => setWishes({ ...wishes, requirements: e.target.value })} />
      <fieldset className="space-y-4">
        <legend className="font-semibold">{request.isOwn ? "Price of this menu" : "Additional charges"}</legend>
        <p className="text-muted">{request.isOwn ? "The customer sees this price before paying." : "Removing a dish does not lower the price."}</p>
        {charges.map((charge, i) => (
          <div key={i} role="group" aria-label={`Charge ${i + 1}`} className="grid items-start gap-3 border-t border-line pt-4 sm:grid-cols-[1.5fr_1fr_1fr_auto]">
            <TextField label="What for" maxLength={100} value={charge.name} onChange={(e) => setCharge(i, { name: e.target.value })} />
            <TextField label="Amount in ₹" inputMode="decimal" value={charge.price} onChange={(e) => setCharge(i, { price: e.target.value })} />
            <Select label="Counted" value={charge.chargeType} onChange={(e) => setCharge(i, { chargeType: e.target.value as Charge["chargeType"] })}>
              <option value="PER_PERSON">Per person</option>
              <option value="FLAT">Once</option>
            </Select>
            <Button variant="danger" className="sm:mt-7" aria-label={`Remove charge ${i + 1}`} onClick={() => {
                setProblem(null);
                setCharges(charges.filter((_, at) => at !== i));
              }}>
              Remove
            </Button>
          </div>
        ))}
        {charges.length < 20 && (
          <Button variant="secondary" onClick={() => setCharges([...charges, { name: "", chargeType: "PER_PERSON", price: "" }])}>
            Add a charge
          </Button>
        )}
      </fieldset>
      <TextArea label="Message to the customer" hint={request.isOwn ? "If you cannot cook this, cancel the booking above." : "Needed when you reject."} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="text-lg" aria-live="polite">
        New total for {booking.guestCount} guests: <strong className="font-semibold text-terracotta">{rupees(total)}</strong>
      </p>
      {problem && <p role="alert" className="font-medium text-terracotta">{problem}</p>}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={busy}>Approve menu</Button>
        {!request.isOwn && <Button variant="danger" busy={busy} onClick={reject}>Reject changes</Button>}
      </div>
    </form>
  );
}
