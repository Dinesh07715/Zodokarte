"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { use, useRef, useState } from "react";
import { z } from "zod";
import { Button, ErrorNotice, Select, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { useSession } from "@/features/auth/api";
import { PAYMENT_STATUS_NAMES, PAYMENT_STATUSES, PURPOSE_NAMES, PURPOSES } from "@/features/payments/api";
import { request } from "@/lib/browser-api";
import { dateTime, phoneNumber, rupees } from "@/lib/format";
import { adminPath, isBookingNumber } from "@/lib/navigation";
import { AdminTitle } from "./admin-shell";
import { useChange } from "./api";
import { ListFilter, Pager, toQuery } from "./list-parts";
import { LoadState } from "@/components/loading";
import { Lines } from "@/components/skeletons";
import { RecordSkeleton, RowsSkeleton } from "./skeletons";

const payment = z.object({
  id: z.string(),
  reference: z.string(),
  contactName: z.string(),
  contactPhone: z.string(),
  purpose: z.enum(PURPOSES),
  provider: z.enum(["RAZORPAY", "OFFLINE", "MOCK"]),
  status: z.enum(PAYMENT_STATUSES),
  method: z.string().nullable(),
  amount: z.string(),
  refundedAmount: z.string(),
  totalAmount: z.string(),
  balanceAmount: z.string(),
  at: z.string(),
  recordedBy: z.string().nullable(),
  transactions: z.array(z.object({ type: z.enum(["CHARGE", "REFUND"]), status: z.enum(["PENDING", "SUCCEEDED", "FAILED"]), amount: z.string(), providerRef: z.string().nullable(), note: z.string().nullable(), at: z.string() })),
});
type Payment = z.output<typeof payment>;
const list = z.object({ page: z.number(), pageSize: z.number(), total: z.number(), payments: z.array(payment) });

const PROVIDER_NAMES: Record<Payment["provider"], string> = { RAZORPAY: "Razorpay", OFFLINE: "In person", MOCK: "Simulated, no real money" };
const how = (p: Payment) => [PROVIDER_NAMES[p.provider], p.method].filter(Boolean).join(", ");

export function PaymentsPage() {
  const [filter, setFilter] = useState({ status: "", search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "payments", filter], queryFn: () => request(list, "GET", `/admin/payments?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Payments" />
      <ListFilter filter={filter} statuses={PAYMENT_STATUS_NAMES} searchLabel="Number, name, phone or payment reference" onChange={setFilter} />
      <LoadState query={query} label="payments">
        <RowsSkeleton />
      </LoadState>
      {query.data?.payments.length === 0 && <p className="text-lg">No payments match.</p>}
      <PaymentList payments={query.data?.payments ?? []} withContact />
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

const PaymentList = ({ payments, withContact }: { payments: Payment[]; withContact?: boolean }) => (
  <ul className="divide-y divide-line">
    {payments.map((p) => (
      <li key={p.id} className="grid gap-x-6 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
        <div>
          <Link href={`/admin/payments/${p.id}`} className="text-lg font-semibold text-green hover:underline">
            {rupees(p.amount)}
          </Link>
          <p>
            {PURPOSE_NAMES[p.purpose]}, {p.reference}
          </p>
        </div>
        <div>
          {withContact && (
            <p>
              {p.contactName}, {phoneNumber(p.contactPhone)}
            </p>
          )}
          <p className="text-muted">{how(p)}</p>
        </div>
        <div>
          <p className="font-semibold text-terracotta">{PAYMENT_STATUS_NAMES[p.status]}</p>
          <p className="text-muted">{dateTime(p.at)}</p>
        </div>
      </li>
    ))}
  </ul>
);

const TRANSACTION_NAMES = {
  CHARGE: { PENDING: "Payment started", SUCCEEDED: "Payment received", FAILED: "Payment failed" },
  REFUND: { PENDING: "Refund on its way", SUCCEEDED: "Refunded", FAILED: "Refund failed" },
};

export function AdminPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const path = `/admin/payments/${encodeURIComponent(id)}` as const;
  const queryKey = ["admin", "payment", id];
  const query = useQuery({ queryKey, queryFn: () => request(payment, "GET", path) });
  const session = useSession();
  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/payments">All payments</TextLink>
        <LoadState query={query} label="payment details">
          <RecordSkeleton />
        </LoadState>
      </>
    );
  }
  const p = query.data;
  const isPaid = p.status === "SUCCEEDED" || p.status === "PARTIALLY_REFUNDED";
  const isOwner = !!session.data?.user && session.data.user.role !== "STAFF";
  const left = (Number(p.amount) - Number(p.refundedAmount)).toFixed(2);
  return (
    <>
      <TextLink href="/admin/payments">All payments</TextLink>
      <AdminTitle title={rupees(p.amount)}>
        <p>{PAYMENT_STATUS_NAMES[p.status]}</p>
      </AdminTitle>
      <dl className="grid max-w-3xl grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-lg">
        <dt className="text-muted">For</dt>
        <dd>
          {PURPOSE_NAMES[p.purpose]}, <TextLink href={adminPath(p.reference)}>{p.reference}</TextLink>
        </dd>
        <dt className="text-muted">Customer</dt>
        <dd>
          {p.contactName}, {phoneNumber(p.contactPhone)}
        </dd>
        <dt className="text-muted">Paid by</dt>
        <dd>{how(p)}</dd>
        {p.recordedBy && (
          <>
            <dt className="text-muted">Recorded by</dt>
            <dd>{p.recordedBy}</dd>
          </>
        )}
        <dt className="text-muted">Refunded</dt>
        <dd>{rupees(p.refundedAmount)}</dd>
        <dt className="text-muted">Whole total</dt>
        <dd>
          {rupees(p.totalAmount)}, of which {rupees(p.balanceAmount)} is unpaid
        </dd>
      </dl>
      <section className="mt-10 max-w-3xl border-t border-line pt-6">
        <h2 className="mb-3 text-2xl text-green">What happened</h2>
        {p.transactions.length === 0 && <p className="text-lg">The customer opened the payment but has not paid.</p>}
        <ul className="space-y-3">
          {p.transactions.map((t, i) => (
            <li key={i}>
              <p className="text-lg">
                {TRANSACTION_NAMES[t.type][t.status]}: {rupees(t.amount)}
              </p>
              {t.note && <p>{t.note}</p>}
              <p className="text-muted">
                {dateTime(t.at)}
                {t.providerRef && <>, reference <span className="break-all">{t.providerRef}</span></>}
              </p>
            </li>
          ))}
        </ul>
      </section>
      {isPaid && isOwner && <RefundForm key={left} left={left} path={path} queryKey={queryKey} isOffline={p.provider === "OFFLINE"} />}
    </>
  );
}

function RefundForm({ left, path, queryKey, isOffline }: { left: string; path: `/${string}`; queryKey: unknown[]; isOffline: boolean }) {
  const [amount, setAmount] = useState(left);
  const [reason, setReason] = useState("");
  const [isSure, setIsSure] = useState(false);
  /** Pressing the button again after a lost answer must not refund twice. */
  const id = useRef<string>(undefined);
  const refund = useChange(payment, queryKey);
  const send = () => {
    id.current ??= crypto.randomUUID();
    refund.mutate({ method: "POST", path: `${path}/refunds`, body: { id: id.current, amount, reason } }, { onSuccess: () => (id.current = undefined), onSettled: () => setIsSure(false) });
  };
  return (
    <form
      className="mt-10 max-w-3xl space-y-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        setIsSure(true);
      }}
    >
      <h2 className="text-2xl text-green">Refund</h2>
      <p>
        {isOffline ? "This only records it: hand the money back yourself." : "The money goes back the way it was paid. Banks usually need some days."} You decide the amount, following the policy the customer accepted.
      </p>
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
        <TextField label="Amount in rupees" inputMode="decimal" required value={amount} onChange={(e) => { setAmount(e.target.value.trim()); setIsSure(false); }} />
        <TextField label="Reason" hint="For your records." required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {isSure ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-lg">Refund {rupees(amount)}?</span>
          <Button variant="danger" busy={refund.isPending} onClick={send}>
            Yes, refund it
          </Button>
          <Button variant="secondary" onClick={() => setIsSure(false)}>
            No
          </Button>
        </div>
      ) : (
        <Button type="submit" variant="danger" disabled={!reason.trim() || !(Number(amount) > 0)}>
          Refund
        </Button>
      )}
      <ErrorNotice error={refund.error} />
    </form>
  );
}

const METHODS = { cash: "Cash", upi: "UPI", "bank transfer": "Bank transfer", card: "Card" };

/** On a booking or order: what was paid, and money received in person. */
export function PaymentsFor({ reference, balance, queryKey }: { reference: string; balance: string; queryKey: unknown[] }) {
  const queryClient = useQueryClient();
  const listKey = ["admin", "payments", "for", reference];
  const query = useQuery({ queryKey: listKey, queryFn: () => request(list, "GET", `/admin/payments?search=${encodeURIComponent(reference)}`) });
  const isOrder = !isBookingNumber(reference);
  const [draft, setDraft] = useState({ amount: "", method: "cash" });
  const id = useRef<string>(undefined);
  const record = useMutation({
    mutationFn: () => {
      id.current ??= crypto.randomUUID();
      return request(payment, "POST", "/admin/payments", { id: id.current, reference, method: draft.method, amount: isOrder ? balance : draft.amount });
    },
    onSuccess: () => {
      id.current = undefined;
      setDraft({ ...draft, amount: "" });
    },
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: listKey })]),
  });
  return (
    <section className="mt-10 max-w-3xl border-t border-line pt-6">
      <h2 className="mb-3 text-2xl text-green">Payments</h2>
      <LoadState query={query} label="payments">
        <Lines />
      </LoadState>
      {query.data?.payments.length === 0 && <p className="text-lg">None yet.</p>}
      <PaymentList payments={query.data?.payments ?? []} />
      {Number(balance) > 0 && (
        <form
          aria-label="Record a payment"
          className="mt-4 flex flex-wrap items-end gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            record.mutate();
          }}
        >
          {!isOrder && <TextField label="Amount received" inputMode="decimal" required value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value.trim() })} />}
          <Select label="Paid by" value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })}>
            {Object.entries(METHODS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary" busy={record.isPending}>
            Record {isOrder ? rupees(balance) : "payment"} received
          </Button>
        </form>
      )}
      <ErrorNotice error={record.error} />
    </section>
  );
}
