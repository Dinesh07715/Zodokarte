"use client";

import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import Link from "next/link";
import { use, useState } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice } from "@/components/form";
import { TextLink } from "@/components/section";
import { callback, REASON_NAMES } from "@/features/contact/api";
import { request } from "@/lib/browser-api";
import { dateTime, phoneNumber, whatsappLink } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { useChange, useMayChange } from "./api";
import { DeleteButton } from "./delete-button";
import { ListFilter, NoteList, Pager, toQuery } from "./list-parts";
import { LoadState } from "@/components/loading";
import { KITCHEN } from "@/lib/brand";
import { RecordSkeleton, RowsSkeleton } from "./skeletons";

const STATUSES = ["NEW", "CONTACTED", "COMPLETED", "CANCELLED"] as const;
type Status = (typeof STATUSES)[number];
const STATUS_NAMES: Record<Status, string> = { NEW: "New", CONTACTED: "Contacted", COMPLETED: "Completed", CANCELLED: "Cancelled" };

const summary = callback.extend({ id: z.string(), status: z.enum(STATUSES), requestedAt: z.string(), message: z.string().nullable() });
const list = z.object({ page: z.number(), pageSize: z.number(), total: z.number(), callbacks: z.array(summary) });
const detail = summary.extend({ nextStatuses: z.array(z.enum(STATUSES)), notes: z.array(z.object({ body: z.string(), author: z.string().nullable(), at: z.string() })) });

export function CallbacksPage() {
  const [filter, setFilter] = useState({ status: "NEW", search: "", page: "1" });
  const query = useQuery({ queryKey: ["admin", "callbacks", filter], queryFn: () => request(list, "GET", `/admin/callbacks?${toQuery(filter)}`), refetchInterval: 60_000 });
  return (
    <>
      <AdminTitle title="Callback requests">
        <p>These customers asked to be phoned. The website never calls them by itself.</p>
      </AdminTitle>
      <ListFilter filter={filter} statuses={STATUS_NAMES} searchLabel="Name or phone" onChange={setFilter} />
      <LoadState query={query} label="callback requests">
        <RowsSkeleton />
      </LoadState>
      {query.data?.callbacks.length === 0 && <p className="text-lg">No requests match.</p>}
      <ul className="divide-y divide-line">
        {query.data?.callbacks.map((c) => (
          <li key={c.id} className="grid gap-x-6 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
            <div>
              <Link href={`/admin/callbacks/${c.id}`} className="text-lg font-semibold text-green hover:underline">
                {c.name}
              </Link>
              <p>
                <a href={`tel:${c.phone}`} className="hover:underline">{phoneNumber(c.phone)}</a>
              </p>
            </div>
            <div>
              <p>{REASON_NAMES[c.reason]}</p>
              <p>Call at {dateTime(c.preferredAt)}</p>
            </div>
            <div>
              <p className="font-semibold text-terracotta">{STATUS_NAMES[c.status]}</p>
              <p className="text-muted">Asked {dateTime(c.requestedAt)}</p>
            </div>
          </li>
        ))}
      </ul>
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

const ACTIONS: Record<Status, string> = { NEW: "Mark as new", CONTACTED: "Mark as contacted", COMPLETED: "Mark as completed", CANCELLED: "Cancel request" };

export function AdminCallbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const path = `/admin/callbacks/${encodeURIComponent(id)}` as const;
  const queryKey = ["admin", "callback", id];
  const query = useQuery({ queryKey, queryFn: () => request(detail, "GET", path) });
  const mayChange = useMayChange();
  const status = useChange(detail, queryKey);
  const note = useChange(detail, queryKey);
  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/callbacks">All callback requests</TextLink>
        <LoadState query={query} label="callback request">
          <RecordSkeleton />
        </LoadState>
      </>
    );
  }
  const c = query.data;
  return (
    <>
      <TextLink href="/admin/callbacks">All callback requests</TextLink>
      <AdminTitle title={c.name}>
        <p>{STATUS_NAMES[c.status]}</p>
      </AdminTitle>
      <div className="max-w-3xl space-y-8">
        <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-lg">
          <dt className="text-muted">Call at</dt>
          <dd className="font-semibold">{dateTime(c.preferredAt)}</dd>
          <dt className="text-muted">Number</dt>
          <dd>{phoneNumber(c.phone)}</dd>
          <dt className="text-muted">About</dt>
          <dd>{REASON_NAMES[c.reason]}</dd>
          <dt className="text-muted">Message</dt>
          <dd className="whitespace-pre-line">{c.message ?? "None"}</dd>
          <dt className="text-muted">Asked</dt>
          <dd>{dateTime(c.requestedAt)}</dd>
        </dl>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`tel:${c.phone}`}>
            <Phone aria-hidden size={20} /> Call customer
          </ButtonLink>
          <ButtonLink href={whatsappLink(c.phone, `Hello ${c.name}, this is ${KITCHEN}. You asked us to call you.`)} variant="secondary">
            <WhatsAppIcon /> WhatsApp customer
          </ButtonLink>
        </div>
        {mayChange && <section aria-label="Change status" className="space-y-4 rounded-lg bg-sand p-6">
          <div className="flex flex-wrap gap-3">
            {c.nextStatuses.map((next) => (
              <Button key={next} variant={next === "CANCELLED" ? "danger" : "primary"} busy={status.isPending} onClick={() => status.mutate({ method: "PATCH", path, body: { status: next } })}>
                {ACTIONS[next]}
              </Button>
            ))}
            <DeleteButton name={`the request of ${c.name}`} path={path} backTo="/admin/callbacks">Your notes on it go too.</DeleteButton>
          </div>
          <ErrorNotice error={status.error} />
        </section>}
        <NoteList notes={c.notes} busy={note.isPending} error={note.error} onAdd={(body, done) => note.mutate({ method: "POST", path: `${path}/notes`, body: { body } }, { onSuccess: done })} />
      </div>
    </>
  );
}
