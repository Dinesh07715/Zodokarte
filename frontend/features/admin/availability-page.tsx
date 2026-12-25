"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Loading, Select, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { bookingWindow, SLOT_NAMES, SLOTS, type Slot } from "@/features/booking/api";
import { request } from "@/lib/browser-api";
import { longDate } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { ledger, type Ledger } from "./api";

const DAYS = 42;

export function AvailabilityPage() {
  const today = useQuery({ queryKey: ["booking-window"], queryFn: () => request(bookingWindow, "GET", "/bookings/window") });
  if (today.isPending) return <Loading />;
  if (today.error) return <ErrorNotice error={today.error} />;
  return <Dates today={today.data.today} />;
}

function Dates({ today }: { today: string }) {
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const [from, setFrom] = useState(today);
  const [editing, setEditing] = useState<{ date: string; slot: Slot }>({ date: today, slot: "LUNCH" });
  const query = useQuery({ queryKey: ["admin", "availability", from], queryFn: () => request(z.array(ledger), "GET", `/admin/availability?from=${from}&days=${DAYS}`) });
  const rows = query.data?.filter((row) => row.bookedCount > 0 || row.isBlocked || row.isHoliday || row.maxBookings !== null || row.maxGuests !== null);
  return (
    <>
      <AdminTitle title="Dates">
        <p>Dates with bookings, or that you have closed or given their own limits. All others follow the general limits in Settings.</p>
      </AdminTitle>
      <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
        <section>
          <TextField className="max-w-xs" label={`Show ${DAYS} days from`} type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          {query.isPending && <Loading />}
          <ErrorNotice error={query.error} />
          {rows?.length === 0 && <p className="mt-6 text-lg">Nothing in these six weeks yet.</p>}
          <ul className="mt-4 divide-y divide-line">
            {rows?.map((row) => (
              <li key={`${row.date} ${row.slot}`} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="text-lg font-medium">
                    {longDate(row.date)}, {SLOT_NAMES[row.slot]}
                  </p>
                  <p>
                    {row.bookedCount} {row.bookedCount === 1 ? "booking" : "bookings"}, {row.bookedGuests} guests
                    {(row.isBlocked || row.isHoliday) && <strong className="font-semibold text-terracotta">. {row.isHoliday ? "Holiday" : "Closed"}{row.reason && `: ${row.reason}`}</strong>}
                  </p>
                  {(row.maxBookings !== null || row.maxGuests !== null) && (
                    <p className="text-muted">
                      Own limits: {row.maxBookings ?? "general"} bookings, {row.maxGuests ?? "general"} guests
                    </p>
                  )}
                </div>
                {isOwner && (
                  <Button variant="secondary" onClick={() => setEditing({ date: row.date, slot: row.slot })}>
                    Change<span className="sr-only">: {longDate(row.date)}, {SLOT_NAMES[row.slot]}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
        {isOwner && <SlotEditor {...editing} onPick={setEditing} />}
      </div>
    </>
  );
}

function SlotEditor({ date, slot, onPick }: { date: string; slot: Slot; onPick: (pick: { date: string; slot: Slot }) => void }) {
  const current = useQuery({
    queryKey: ["admin", "availability", "slot", date, slot],
    queryFn: async () => (await request(z.array(ledger), "GET", `/admin/availability?from=${date}&days=1`)).find((row) => row.slot === slot) ?? null,
  });
  return (
    <section className="space-y-5 self-start rounded-lg bg-sand p-6">
      <h2 className="text-2xl text-green">Close or limit a date</h2>
      <TextField label="Date" type="date" value={date} onChange={(e) => e.target.value && onPick({ date: e.target.value, slot })} />
      <Select label="Meal" value={slot} onChange={(e) => onPick({ date, slot: e.target.value as Slot })}>
        {SLOTS.map((s) => (
          <option key={s} value={s}>
            {SLOT_NAMES[s]}
          </option>
        ))}
      </Select>
      {current.isPending && <Loading />}
      <ErrorNotice error={current.error} />
      {current.data !== undefined && <SlotForm key={`${date} ${slot} ${current.dataUpdatedAt}`} date={date} slot={slot} row={current.data} />}
    </section>
  );
}

const toLimit = (text: string) => (text.trim() ? Number(text) : null);

function SlotForm({ date, slot, row }: { date: string; slot: Slot; row: Ledger | null }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState({
    isBlocked: row?.isBlocked ?? false,
    isHoliday: row?.isHoliday ?? false,
    reason: row?.reason ?? "",
    maxBookings: row?.maxBookings?.toString() ?? "",
    maxGuests: row?.maxGuests?.toString() ?? "",
  });
  const save = useMutation({
    mutationFn: () => request(ledger, "PUT", `/admin/availability/${date}/${slot}`, { ...draft, maxBookings: toLimit(draft.maxBookings), maxGuests: toLimit(draft.maxGuests) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "availability"] }),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <Checkbox label="Closed for bookings" checked={draft.isBlocked} onChange={(e) => setDraft({ ...draft, isBlocked: e.target.checked })} />
      <Checkbox label="Holiday" checked={draft.isHoliday} onChange={(e) => setDraft({ ...draft, isHoliday: e.target.checked })} />
      <TextField label="Reason (only staff see it)" value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} />
      <TextField label="Bookings, at most" hint="Empty: the general limit" inputMode="numeric" value={draft.maxBookings} onChange={(e) => setDraft({ ...draft, maxBookings: e.target.value })} />
      <TextField label="Guests, at most" hint="Empty: the general limit" inputMode="numeric" value={draft.maxGuests} onChange={(e) => setDraft({ ...draft, maxGuests: e.target.value })} />
      {row && row.bookedCount > 0 && <p>This meal already has {row.bookedCount} booked. They stay when you close it.</p>}
      <Button type="submit" busy={save.isPending}>
        Save date
      </Button>
      <ErrorNotice error={save.error} />
    </form>
  );
}
