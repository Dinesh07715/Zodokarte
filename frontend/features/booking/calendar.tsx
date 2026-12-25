"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { ErrorNotice, Loading } from "@/components/form";
import { request } from "@/lib/browser-api";
import { longDate } from "@/lib/format";
import { availability, type Slot, type SlotStatus } from "./api";

const REASONS: Record<Exclude<SlotStatus, "AVAILABLE">, string> = {
  FULL: "fully booked",
  CLOSED: "closed",
  TOO_SOON: "too soon",
  TOO_FAR: "not open yet",
  NOT_OFFERED: "not offered",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const monthOf = (day: string) => day.slice(0, 7);
/** Moves "2026-12" by whole months. */
const shift = (month: string, by: number) => {
  const [year, index] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
};

export function Calendar({ today, guests, slot, value, onChange }: { today: string; guests: number; slot: Slot; value: string | null; onChange: (day: string) => void }) {
  const [month, setMonth] = useState(monthOf(value ?? today));
  const first = `${month}-01`;
  const dayCount = new Date(`${shift(month, 1)}-01`).getTime() / 86_400_000 - new Date(first).getTime() / 86_400_000;
  const offset = (new Date(first).getUTCDay() + 6) % 7;
  const query = useQuery({
    queryKey: ["availability", month, guests],
    queryFn: () => request(availability, "GET", `/bookings/availability?from=${first}&days=${dayCount}&guests=${guests}`),
    staleTime: 15_000,
  });
  const title = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(first));
  const navClass = "grid size-12 place-items-center rounded-md text-green hover:bg-sand disabled:invisible";

  return (
    <div className="max-w-lg rounded-lg border border-line bg-white p-3 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Previous month" className={navClass} disabled={month <= monthOf(today)} onClick={() => setMonth(shift(month, -1))}>
          <ChevronLeft aria-hidden />
        </button>
        <h3 aria-live="polite" className="text-xl">{title}</h3>
        <button type="button" aria-label="Next month" className={navClass} onClick={() => setMonth(shift(month, 1))}>
          <ChevronRight aria-hidden />
        </button>
      </div>
      {query.isPending && <Loading>Checking dates…</Loading>}
      <ErrorNotice error={query.error} />
      {query.data && (
        <>
          <div aria-hidden className="grid grid-cols-7 text-center text-sm text-muted">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div role="group" aria-label={title} className="mt-1 grid grid-cols-7 gap-1">
            {query.data.map(({ date, slots }, i) => {
              const status = slots.find((s) => s.slot === slot)?.status ?? "NOT_OFFERED";
              const isFree = status === "AVAILABLE";
              return (
                <button
                  key={date}
                  type="button"
                  disabled={!isFree}
                  aria-pressed={value === date}
                  style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  onClick={() => onChange(date)}
                  className={`flex min-h-12 flex-col items-center justify-center rounded-md text-lg ${
                    isFree ? "bg-sand font-semibold text-green hover:bg-spice aria-pressed:bg-green aria-pressed:text-white" : "text-muted"
                  }`}
                >
                  <span className="sr-only">{isFree ? longDate(date) : `${longDate(date)}, ${REASONS[status]}`}</span>
                  <span aria-hidden>{Number(date.slice(8))}</span>
                  {(status === "FULL" || status === "CLOSED") && <span aria-hidden className="text-xs leading-none">{status === "FULL" ? "Full" : "Closed"}</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-muted">Shaded dates can take your number of guests.</p>
        </>
      )}
    </div>
  );
}
