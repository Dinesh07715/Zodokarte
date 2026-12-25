"use client";

import { useState, type ReactNode } from "react";
import { Button, ErrorNotice, Select, TextField } from "@/components/form";

export interface Filter {
  status: string;
  search: string;
  page: string;
}
export const toQuery = (filter: Filter) => new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();

export function ListFilter({ filter, statuses, onChange }: { filter: Filter; statuses: Record<string, string>; onChange: (filter: Filter) => void }) {
  const [search, setSearch] = useState(filter.search);
  return (
    <form
      className="mb-8 flex flex-wrap items-end gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onChange({ ...filter, search: search.trim(), page: "1" });
      }}
    >
      <Select label="Status" value={filter.status} onChange={(e) => onChange({ ...filter, status: e.target.value, page: "1" })}>
        <option value="">All</option>
        {Object.entries(statuses).map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </Select>
      <TextField label="Number, name or phone" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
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
  const [message, setMessage] = useState("");
  if (statuses.length === 0) return null;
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
