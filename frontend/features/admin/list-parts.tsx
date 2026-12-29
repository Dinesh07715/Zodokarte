"use client";

import { Mail, Phone } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/button-link";
import { Button, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { dateTime, whatsappLink } from "@/lib/format";
import { useMayChange } from "./api";

export interface Filter {
  status: string;
  search: string;
  page: string;
}
export const toQuery = (filter: Filter & { menu?: string }) => new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();

export function ListFilter<F extends Filter>({ filter, statuses, searchLabel = "Number, name or phone", onChange }: { filter: F; /** Without them nothing is asked. */ statuses?: Record<string, string>; searchLabel?: string; onChange: (filter: F) => void }) {
  const [search, setSearch] = useState(filter.search);
  return (
    <form
      className="mb-8 flex flex-wrap items-end gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onChange({ ...filter, search: search.trim(), page: "1" });
      }}
    >
      {statuses && (
        <Select label="Status" value={filter.status} onChange={(e) => onChange({ ...filter, status: e.target.value, page: "1" })}>
          <option value="">All</option>
          {Object.entries(statuses).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      )}
      <TextField label={searchLabel} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}

export function Pager({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  if (total <= pageSize) return null;
  return (
    <div className="mt-6 flex items-center gap-4">
      <Button variant="secondary" disabled={page === 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span>
        Page {page} of {Math.ceil(total / pageSize)}
      </span>
      <Button variant="secondary" disabled={page * pageSize >= total} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </div>
  );
}

/** Moves a booking or an order on, with a message for the customer. */
export function StatusChange<S extends string>({
  statuses,
  actions,
  busy,
  error,
  onChange,
  children,
}: {
  statuses: S[];
  actions: Partial<Record<S, string>>;
  busy: boolean;
  error: unknown;
  onChange: (body: { status: S; note: string }, done: () => void) => void;
  children?: ReactNode;
}) {
  const mayChange = useMayChange();
  const [message, setMessage] = useState("");
  if (statuses.length === 0 || !mayChange) return null;
  return (
    <section aria-label="Change status" className="mb-10 max-w-3xl space-y-4 rounded-lg bg-sand p-6">
      <TextField label="Message to the customer" hint="Optional, but needed to cancel. It appears in their timeline." value={message} onChange={(e) => setMessage(e.target.value)} />
      <div className="flex flex-wrap gap-3">
        {statuses.map((next) => (
          <Button key={next} variant={next === "CANCELLED" ? "danger" : "primary"} disabled={next === "CANCELLED" && !message.trim()} busy={busy} onClick={() => onChange({ status: next, note: message }, () => setMessage(""))}>
            {actions[next] ?? next}
          </Button>
        ))}
      </div>
      {children && <p className="text-muted">{children}</p>}
      <ErrorNotice error={error} />
    </section>
  );
}

export function NoteList({ notes, busy, error, onAdd }: { notes: { body: string; author: string | null; at: string }[]; busy: boolean; error: unknown; onAdd: (body: string, done: () => void) => void }) {
  const mayChange = useMayChange();
  const [note, setNote] = useState("");
  if (!mayChange && notes.length === 0) return null;
  return (
    <section className="mt-10 max-w-3xl border-t border-line pt-6">
      <h2 className="mb-3 text-2xl text-green">Internal notes</h2>
      <ul className="mb-5 space-y-3">
        {notes.map((n, i) => (
          <li key={i}>
            <p className="whitespace-pre-line">{n.body}</p>
            <p className="text-muted">
              {n.author ?? "Former staff"}, {dateTime(n.at)}
            </p>
          </li>
        ))}
      </ul>
      {mayChange && <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          onAdd(note, () => setNote(""));
        }}
      >
        <TextArea label="New note" hint="Customers never see these." rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!note.trim()} busy={busy}>
          Add note
        </Button>
        <ErrorNotice error={error} />
      </form>}
    </section>
  );
}

export const ContactCustomer = ({ name, phone, email, about }: { name: string | null; phone: string; email?: string | null; about?: string }) => (
  <div className="mb-8 flex flex-wrap gap-3">
    <ButtonLink href={`tel:${phone}`} variant="secondary">
      <Phone aria-hidden size={20} /> Call
    </ButtonLink>
    <ButtonLink href={whatsappLink(phone, `Hello${name ? ` ${name}` : ""}${about ? `, about ${about}` : ""}: `)} variant="secondary">
      <WhatsAppIcon /> WhatsApp
    </ButtonLink>
    {email && (
      <ButtonLink href={`mailto:${email}`} variant="secondary">
        <Mail aria-hidden size={20} /> Email
      </ButtonLink>
    )}
  </div>
);
