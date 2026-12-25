import { DetailBlock, Timeline } from "@/components/details";
import { OrderTotal } from "@/features/cart/cart-page";
import { PACKAGING_NAMES } from "@/features/snacks/schemas";
import { phoneNumber, rupees } from "@/lib/format";
import { ORDER_STATUS_NAMES, type Order } from "./api";

/** Shown to the customer and, with more around it, to staff. */
export function OrderDetails({ order }: { order: Order }) {
  const { contact, address } = order;
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <DetailBlock title="Progress">
        <Timeline entries={order.timeline} names={ORDER_STATUS_NAMES} />
      </DetailBlock>
      <DetailBlock title="Delivery">
        <address className="not-italic">
          {address.addressLine}
          {address.landmark && `, near ${address.landmark}`}, {address.city}{address.state && `, ${address.state}`} {address.pincode}
        </address>
        {order.distanceKm !== null && <p className="text-muted">{order.distanceKm} km by road</p>}
        <p className="mt-3">
          {contact.name}, {phoneNumber(contact.phone)}
          {contact.email && `, ${contact.email}`}
        </p>
        {order.instructions && <p className="mt-3 whitespace-pre-line">{order.instructions}</p>}
      </DetailBlock>
      <DetailBlock title="Snacks">
        <ul className="space-y-3">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-6">
              <span>
                {item.quantity} × {item.name}, {item.pack}
                <span className="block text-muted">
                  {rupees(item.unitPrice)} each. {PACKAGING_NAMES[item.packaging]}
                </span>
              </span>
              <span>{rupees(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
      </DetailBlock>
      <DetailBlock title="Price">
        <OrderTotal subtotal={order.subtotal} charge={order.deliveryCharge} total={order.totalAmount} />
        <p className="mt-3">
          Paid so far: {rupees(order.amountPaid)}. Left to pay: {rupees(order.balanceAmount)}.
        </p>
      </DetailBlock>
      <div className="lg:col-span-2">
        <DetailBlock title="Cancellation policy">
          <p className="whitespace-pre-line">{order.cancellationPolicy}</p>
        </DetailBlock>
      </div>
    </div>
  );
}
