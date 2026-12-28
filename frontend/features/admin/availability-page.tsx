"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, Select, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { SLOT_NAMES, SLOTS, type Slot } from "@/features/booking/api";
import { request, send } from "@/lib/browser-api";
import { longDate, monthName, shiftMonth } from "@/lib/format";
import { AdminTitle } from "./admin-shell";
import { ledger, type Ledger } from "./api";
import { LoadState } from "@/components/loading";
import { Lines, SimpleRowsSkeleton } from "@/components/skeletons";
import { CalendarSkeleton } from "./skeletons";

/** The API names every meal it knows, also those without a delivery slot. It refuses any other. */
const knownMeals = z.object({ today: z.iso.date(), deliverySlots: z.record(z.string(), z.unknown()) });

export function AvailabilityPage() {
  const query = useQuery({ queryKey: ["admin", "known-meals"], queryFn: () => request(knownMeals, "GET", "/bookings/window") });
  if (!query.data) {
    return (
      <>
        <AdminTitle title="Dates" />
        <LoadState query={query} label="dates">
          <CalendarSkeleton />
        </LoadState>
      </>
    );
  }
  const { today, deliverySlots } = query.data;
  return <Dates today={today} meals={SLOTS.filter((slot) => slot in deliverySlots)} />;
}

type Choice = { date: string; slot: Slot };
const LETTERS: Record<Slot, string> = { BREAKFAST: "B", LUNCH: "L", DINNER: "D" };

function Dates({ today, meals }: { today: string; meals: Slot[] }) {
  const isOwner = useSession().data?.user?.role !== "STAFF";
  const [month, setMonth] = useState(today.slice(0, 7));
  const [editing, setEditing] = useState<Choice>({ date: today, slot: "LUNCH" });
  const first = `${month}-01`;
  const dayCount = (Date.parse(`${shiftMonth(month, 1)}-01`) - Date.parse(first)) / 86_400_000;
  const query = useQuery({ queryKey: ["admin", "availability", month], queryFn: () => request(z.array(ledger), "GET", `/admin/availability?from=${first}&days=${dayCount}`) });
  const rows = query.data?.filter((row) => row.bookedCount > 0 || row.isBlocked || row.isHoliday || row.maxBookings !== null || row.maxGuests !== null);
  const navClass = "grid size-12 place-items-center rounded-md text-green hover:bg-sand";
  return (
    <>
      <AdminTitle title="Dates">
        <p>Bookings on each day, and the days you have closed or given their own limits. All others follow the general limits in Settings.</p>
      </AdminTitle>
      <div className="grid gap-12 xl:grid-cols-[1.5fr_1fr]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <button type="button" aria-label="Previous month" className={navClass} onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft aria-hidden />
            </button>
            <h2 aria-live="polite" className="text-2xl text-green">{monthName(month)}</h2>
            <button type="button" aria-label="Next month" className={navClass} onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight aria-hidden />
            </button>
          </div>
          <div aria-hidden className="grid grid-cols-7 text-center text-sm text-muted">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div role="group" aria-label={monthName(month)} className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: dayCount }, (_, i) => {
              const date = `${month}-${String(i + 1).padStart(2, "0")}`;
              return <Day key={date} date={date} column={i === 0 ? ((new Date(first).getUTCDay() + 6) % 7) + 1 : undefined} isToday={date === today} rows={rows?.filter((row) => row.date === date) ?? []} isChosen={isOwner && editing.date === date} onPick={isOwner ? () => setEditing({ ...editing, date }) : undefined} />;
            })}
          </div>
          <p className="mt-3 text-muted">{meals.includes("BREAKFAST") && "B is breakfast, "}L is lunch and D is dinner, with the number of bookings.</p>

          <h2 className="mt-10 text-2xl text-green">In detail</h2>
          <LoadState query={query} label="bookings of this month">
            <SimpleRowsSkeleton count={3} withButton={isOwner} />
          </LoadState>
          {rows?.length === 0 && <p className="mt-3 text-lg">Nothing in this month yet.</p>}
          <ul className="divide-y divide-line">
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
        {isOwner && (
          <div className="space-y-8">
            <SlotEditor {...editing} meals={meals} onPick={setEditing} />
            <RangeForm today={today} meals={meals} />
          </div>
        )}
      </div>
    </>
  );
}

function Day({ date, column, isToday, rows, isChosen, onPick }: { date: string; column?: number; isToday: boolean; rows: Ledger[]; isChosen: boolean; onPick?: () => void }) {
  const isClosed = (row: Ledger) => row.isBlocked || row.isHoliday;
  const summary = rows.map((row) => `${SLOT_NAMES[row.slot].toLowerCase()} ${[row.bookedCount > 0 && `${row.bookedCount} booked`, isClosed(row) && (row.isHoliday ? "holiday" : "closed")].filter(Boolean).join(", ") || "own limits"}`);
  const className = `flex min-h-16 w-full flex-col items-center rounded-md border p-1 text-center ${isChosen ? "border-2 border-green" : "border-line"} ${rows.length > 1 && rows.every(isClosed) ? "bg-sand" : "bg-white"} ${onPick ? "hover:border-green" : ""}`;
  const content = (
    <>
      <span className="sr-only">
        {longDate(date)}
        {summary.length > 0 && `: ${summary.join("; ")}`}
      </span>
      <span aria-hidden className={isToday ? "min-w-7 rounded-full bg-green px-1.5 font-semibold text-white" : ""}>{Number(date.slice(8))}</span>
      {rows.filter((row) => row.bookedCount > 0 || isClosed(row)).map((row) => (
        <span key={row.slot} aria-hidden className="text-sm leading-tight">
          {LETTERS[row.slot]} {row.bookedCount > 0 && <strong className="font-semibold">{row.bookedCount}</strong>} {isClosed(row) && <span className="text-terracotta max-sm:hidden">{row.isHoliday ? "holiday" : "closed"}</span>}
          {isClosed(row) && <span className="text-terracotta sm:hidden">✕</span>}
        </span>
      ))}
    </>
  );
  const style = { gridColumnStart: column };
  return onPick ? (
    <button type="button" aria-pressed={isChosen} onClick={onPick} style={style} className={className}>
      {content}
    </button>
  ) : (
    <div style={style} className={className}>
      {content}
    </div>
  );
}

function RangeForm({ today, meals }: { today: string; meals: Slot[] }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState({ from: today, to: today, meal: "ALL", state: "HOLIDAY", reason: "" });
  const save = useMutation({
    mutationFn: () => send("POST", "/admin/availability", { from: draft.from, to: draft.to, state: draft.state, reason: draft.reason, slots: draft.meal === "ALL" ? meals : [draft.meal] }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "availability"] }),
  });
  const change = (part: Partial<typeof draft>) => {
    save.reset();
    setDraft({ ...draft, ...part });
  };
  return (
    <form
      aria-label="Many days at once"
      className="space-y-4 rounded-lg bg-sand p-6"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <h2 className="text-2xl text-green">Many days at once</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="First day" type="date" required value={draft.from} onChange={(e) => change({ from: e.target.value, to: e.target.value > draft.to ? e.target.value : draft.to })} />
        <TextField label="Last day" type="date" required min={draft.from} value={draft.to} onChange={(e) => change({ to: e.target.value })} />
        <Select label="Meals" value={draft.meal} onChange={(e) => change({ meal: e.target.value })}>
          <option value="ALL">All meals</option>
          {meals.map((meal) => (
            <option key={meal} value={meal}>
              Only {SLOT_NAMES[meal].toLowerCase()}
            </option>
          ))}
        </Select>
        <Select label="Make them" value={draft.state} onChange={(e) => change({ state: e.target.value })}>
          <option value="HOLIDAY">Holiday</option>
          <option value="CLOSED">Closed</option>
          <option value="OPEN">Open again</option>
        </Select>
      </div>
      {draft.state !== "OPEN" && <TextField label="Why (only staff see it)" maxLength={200} value={draft.reason} onChange={(e) => change({ reason: e.target.value })} />}
      <Button type="submit" busy={save.isPending}>
        Save these days
      </Button>
      <ErrorNotice error={save.error} />
      {save.isSuccess && <p role="status">Saved. Existing bookings stay.</p>}
    </form>
  );
}

function SlotEditor({ date, slot, meals, onPick }: { date: string; slot: Slot; meals: Slot[]; onPick: (pick: Choice) => void }) {
  const current = useQuery({
    queryKey: ["admin", "availability", "slot", date, slot],
    queryFn: async () => (await request(z.array(ledger), "GET", `/admin/availability?from=${date}&days=1`)).find((row) => row.slot === slot) ?? null,
  });
  return (
    <section className="space-y-5 self-start rounded-lg bg-sand p-6">
      <h2 className="text-2xl text-green">Close or limit a date</h2>
      <TextField label="Date" type="date" value={date} onChange={(e) => e.target.value && onPick({ date: e.target.value, slot })} />
      <Select label="Meal" value={slot} onChange={(e) => onPick({ date, slot: e.target.value as Slot })}>
        {meals.map((s) => (
          <option key={s} value={s}>
            {SLOT_NAMES[s]}
          </option>
        ))}
      </Select>
      <LoadState query={current} label="this date">
        <Lines />
      </LoadState>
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
