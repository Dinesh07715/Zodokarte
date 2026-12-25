"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { ErrorNotice, Loading } from "@/components/form";
import { TextLink } from "@/components/section";
import { ORDER_STATUS_NAMES, type OrderStatus } from "@/features/orders/api";
import { OrderDetails } from "@/features/orders/order-details";
import { request } from "@/lib/browser-api";
import { dateTime, mapLink, phoneNumber, rupees } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { adminOrder, orderList, useChange } from "./api";
import { PaymentsFor } from "./payments-page";
import { ListFilter, Pager, StatusChange, toQuery } from "./list-parts";

export function OrdersPage() {
  const [filter, setFilter] = useState({ status: "PLACED", search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "orders", filter], queryFn: () => request(orderList, "GET", `/admin/orders?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Snack orders" />
      <ListFilter filter={filter} statuses={ORDER_STATUS_NAMES} onChange={setFilter} />
      {query.isPending && <Loading />}
      <ErrorNotice error={query.error} />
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
  const status = useChange(adminOrder, queryKey);
  if (query.isPending) return <Loading />;
  if (!query.data) return <ErrorNotice error={query.error} />;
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
      <OrderDetails order={order} />
      <PaymentsFor reference={order.orderNumber} balance={order.status === "CANCELLED" ? "0" : order.balanceAmount} queryKey={queryKey} />
      <p className="mt-8"><TextLink href={mapLink(order.address)}>Open the address in Google Maps</TextLink></p>
    </>
  );
}
