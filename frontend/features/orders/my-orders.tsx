"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, Loading } from "@/components/form";
import { PageHeader, TextLink } from "@/components/section";
import { AccountNav, CancelButton, CustomerOnly, OtherNumberHint } from "@/features/auth/customer-only";
import { SignOutButton } from "@/features/auth/login-page";
import { useReorder } from "@/features/cart/api";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { PaymentPanel } from "@/features/payments/payment-panel";
import { PaymentState } from "@/features/payments/payment-state";
import { request, RequestError } from "@/lib/browser-api";
import { dateTime, rupees } from "@/lib/format";
import { order, ORDER_STATUS_NAMES, orderSummary, type OrderStatus } from "./api";
import { OrderDetails } from "./order-details";

export const MyOrders = () => (
  <CustomerOnly path="/my-orders">
    <PageHeader title="My orders">
      <AccountNav current="/my-orders" />
    </PageHeader>
    <div className="container-page space-y-8 pb-20">
      <OrderList />
      <SignOutButton to="/" />
    </div>
  </CustomerOnly>
);

function OrderList() {
  const query = useQuery({ queryKey: ["orders"], queryFn: () => request(z.array(orderSummary), "GET", "/orders") });
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorNotice error={query.error} />;
  if (query.data.length === 0) {
    return (
      <div>
        <p className="mb-5 text-lg">You have no snack orders yet.</p>
        <ButtonLink href="/snacks">See our snacks</ButtonLink>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {query.data.map((o) => (
        <li key={o.orderNumber} className="rounded-lg border border-line bg-white p-5">
          <p className="font-semibold text-terracotta">{ORDER_STATUS_NAMES[o.status]}</p>
          <h2 className="mt-1 text-xl text-green">
            <Link href={`/my-orders/${o.orderNumber}`} className="hover:underline">
              {o.orderNumber}
            </Link>
          </h2>
          <p className="mt-2">
            {o.itemCount} {o.itemCount === 1 ? "pack" : "packs"}, {rupees(o.totalAmount)}
          </p>
          <PaymentState {...o} isCancelled={o.status === "CANCELLED"} />
          <p className="text-muted">{dateTime(o.placedAt)}</p>
        </li>
      ))}
    </ul>
  );
}

const HEADLINES: Record<OrderStatus, { title: string; text: string }> = {
  PLACED: { title: "We have your order", text: "Thank you for ordering from us. Your snacks are set aside." },
  PAYMENT_CONFIRMED: { title: "Your payment has arrived", text: "Thank you. Your order is placed and paid in full. We will accept it next." },
  ACCEPTED: { title: "Your order is accepted", text: "We will start on it soon." },
  PREPARING: { title: "Your snacks are being prepared", text: "The kitchen is at work." },
  READY_FOR_DISPATCH: { title: "Your order is packed", text: "It leaves our kitchen next." },
  OUT_FOR_DELIVERY: { title: "Your order is on its way", text: "Please keep your phone close." },
  DELIVERED: { title: "Delivered", text: "Thank you for ordering from us." },
  CANCELLED: { title: "This order is cancelled", text: "" },
};

export function MyOrder({ params }: { params: Promise<{ number: string }> }) {
  const { number } = use(params);
  return (
    <CustomerOnly path={`/my-orders/${number}`}>
      <OrderView number={number} />
    </CustomerOnly>
  );
}

function OrderView({ number }: { number: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["order", number];
  const path = `/orders/${encodeURIComponent(number)}` as const;
  const query = useQuery({ queryKey, queryFn: () => request(order, "GET", path), refetchInterval: 60_000 });
  const cancel = useMutation({
    mutationFn: () => request(order, "POST", `${path}/cancel`),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey }),
  });

  const reorder = useReorder(number);

  if (query.isPending) return <div className="container-page py-16"><Loading /></div>;
  if (!query.data) {
    return (
      <div className="container-page space-y-6 py-16">
        <h1 className="text-4xl text-green">Order {number}</h1>
        <ErrorNotice error={query.error} />
        {query.error instanceof RequestError && query.error.status === 404 && <OtherNumberHint />}
        <TextLink href="/my-orders">All my orders</TextLink>
      </div>
    );
  }
  const { title, text } = HEADLINES[query.data.status];
  const isOver = query.data.status === "DELIVERED" || query.data.status === "CANCELLED";
  return (
    <>
      <PageHeader title={title}>
        <p>{query.data.status === "CANCELLED" ? query.data.cancellationReason : text}</p>
        <p className="mt-2">
          Order number <strong className="font-semibold text-charcoal">{query.data.orderNumber}</strong>
        </p>
      </PageHeader>
      <div className="container-page space-y-10 pb-20">
        <PaymentPanel reference={query.data.orderNumber} contact={query.data.contact} queryKey={queryKey} />
        <OrderDetails order={query.data} />
        <section className="border-t border-line pt-6">
          <h2 className="mb-4 text-2xl text-green">Questions about this order?</h2>
          <ContactButtons reason="EXISTING_ORDER" reference={query.data.orderNumber} />
        </section>
        <ErrorNotice error={cancel.error ?? reorder.error} />
        {reorder.data && reorder.data.skipped.length > 0 && (
          <p role="status" className="text-lg">
            {reorder.data.cart.itemCount > 0 ? "The rest is in your cart, but these cannot be ordered now: " : "These cannot be ordered now: "}
            {reorder.data.skipped.join("; ")}. <TextLink href="/cart">See your cart</TextLink>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <TextLink href="/my-orders">All my orders</TextLink>
          {isOver && (
            <Button variant="secondary" busy={reorder.isPending} onClick={() => reorder.mutate()}>
              Order again
            </Button>
          )}
          {query.data.canCancel && <CancelButton label="Cancel order" question="Cancel this order?" busy={cancel.isPending} onConfirm={() => cancel.mutate()} />}
        </div>
      </div>
    </>
  );
}
