"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { Button, ErrorNotice, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { ORDER_STATUS_NAMES, type Order, type OrderStatus } from "@/features/orders/api";
import { PaymentState } from "@/features/payments/payment-state";
import { OrderDetails } from "@/features/orders/order-details";
import { request } from "@/lib/browser-api";
import { dateTime, mapLink, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { DeleteButton } from "./delete-button";
import { adminOrder, orderList, useChange, useMayChange } from "./api";
import { OrderSlip } from "./kitchen-slip";
import { PaymentsFor } from "./payments-page";
import { ContactCustomer, ListFilter, Pager, StatusChange, toQuery } from "./list-parts";
import { LoadState } from "@/components/loading";
import { OrderSkeleton, RowsSkeleton } from "./skeletons";

export function OrdersPage() {
  const [filter, setFilter] = useState({ status: "TO_ACCEPT", search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "orders", filter], queryFn: () => request(orderList, "GET", `/admin/orders?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Snack orders" />
      <ListFilter filter={filter} statuses={{ TO_ACCEPT: "To accept", ...ORDER_STATUS_NAMES }} onChange={setFilter} />
      <LoadState query={query} label="snack orders">
        <RowsSkeleton />
      </LoadState>
      {query.data?.orders.length === 0 && <p className="text-lg">No orders match.</p>}
      <ul className="divide-y divide-line">
        {query.data?.orders.map((o) => (
          <li key={o.orderNumber} className="grid gap-x-6 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
            <div>
              <Link href={`/admin/orders/${o.orderNumber}`} className="text-lg font-semibold text-green hover:underline">
                {o.orderNumber}
              </Link>
              <p>
                {o.itemCount} {o.itemCount === 1 ? "pack" : "packs"}, {rupees(o.totalAmount)}
              </p>
            </div>
            <div>
              <p>
                {o.contactName}, {phoneNumber(o.contactPhone)}
              </p>
              <p className="text-muted">PIN code {o.pincode}</p>
            </div>
            <div>
              <p className="font-semibold text-terracotta">{ORDER_STATUS_NAMES[o.status]}</p>
              <PaymentState {...o} isCancelled={o.status === "CANCELLED"} />
              <p className="text-muted">{dateTime(o.placedAt)}</p>
            </div>
          </li>
        ))}
      </ul>
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

const ACTIONS: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: "Accept order",
  PREPARING: "Start preparing",
  READY_FOR_DISPATCH: "Mark as packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Mark as delivered",
  CANCELLED: "Cancel order",
};

export function AdminOrderPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  const path = `/admin/orders/${encodeURIComponent(number)}` as const;
  const queryKey = ["admin", "order", number];
  const query = useQuery({ queryKey, queryFn: () => request(adminOrder, "GET", path) });
  const mayChange = useMayChange();
  const status = useChange(adminOrder, queryKey);
  const delivery = useChange(adminOrder, queryKey);
  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/orders">All snack orders</TextLink>
        <AdminTitle title={number} />
        <LoadState query={query} label="order details">
          <OrderSkeleton />
        </LoadState>
      </>
    );
  }
  const order = query.data;
  return (
    <>
      <TextLink href="/admin/orders">All snack orders</TextLink>
      <AdminTitle title={order.orderNumber}>
        <p>{ORDER_STATUS_NAMES[order.status]}</p>
      </AdminTitle>
      <StatusChange statuses={order.nextStatuses} actions={ACTIONS} busy={status.isPending} error={status.error} onChange={(body, done) => status.mutate({ method: "PATCH", path: `${path}/status`, body }, { onSuccess: done })}>
        {order.status === "PLACED" && "Not paid yet. The packs are set aside; accept it only once you have agreed the payment with the customer."}
        {order.status === "READY_FOR_DISPATCH" && "Sending it out takes the packs out of your stock."}
      </StatusChange>
      {mayChange && order.status === "CANCELLED" && (
        <div className="mb-8 flex">
          <DeleteButton name={`order ${order.orderNumber}`} path={path} backTo="/admin/orders">
            The customer no longer sees it either. An order with a payment cannot be deleted: it belongs to your records.
          </DeleteButton>
        </div>
      )}
      <OrderSlip order={order} />
      <ContactCustomer {...order.contact} about={`order ${order.orderNumber}`} />
      <OrderDetails order={order} />
      {mayChange && order.canEditDelivery && <DeliveryForm key={JSON.stringify([order.contact, order.address, order.instructions])} order={order} busy={delivery.isPending} error={delivery.error} onSave={(body) => delivery.mutate({ method: "PUT", path: `${path}/delivery`, body })} />}
      <PaymentsFor reference={order.orderNumber} balance={order.status === "CANCELLED" ? "0" : order.balanceAmount} queryKey={queryKey} />
      <p className="mt-8"><TextLink href={mapLink(order.address)}>Open the address in Google Maps</TextLink></p>
    </>
  );
}

function DeliveryForm({ order, busy, error, onSave }: { order: Order; busy: boolean; error: unknown; onSave: (body: object) => void }) {
  const [draft, setDraft] = useState({
    name: order.contact.name,
    phone: order.contact.phone,
    addressLine: order.address.addressLine,
    landmark: order.address.landmark ?? "",
    instructions: order.instructions ?? "",
  });
  return (
    <details className="mt-8 max-w-3xl rounded-lg bg-sand p-6">
      <summary className="cursor-pointer text-xl font-semibold text-green">Change the delivery details</summary>
      <form
        className="mt-5 grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft);
        }}
      >
        <TextField label="Name" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField label="Mobile number" type="tel" required value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        <TextField className="sm:col-span-2" label={`Address in ${order.address.city} ${order.address.pincode}`} hint="City and PIN code decided the delivery charge. For another PIN code, cancel this order and let the customer order again." required maxLength={300} value={draft.addressLine} onChange={(e) => setDraft({ ...draft, addressLine: e.target.value })} />
        <TextField className="sm:col-span-2" label="Landmark (optional)" maxLength={200} value={draft.landmark} onChange={(e) => setDraft({ ...draft, landmark: e.target.value })} />
        <TextArea className="sm:col-span-2" label="Delivery instructions (optional)" rows={3} maxLength={500} value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} />
        <Button type="submit" busy={busy} className="sm:justify-self-start">
          Save delivery details
        </Button>
        <div className="empty:hidden sm:col-span-2">
          <ErrorNotice error={error} />
        </div>
      </form>
    </details>
  );
}
