"use client";

import { useState } from "react";
import { rupees } from "@/lib/format";

export interface MoneyRow {
  period: string;
  catering: number;
  snacks: number;
}

/** Round steps, so that the lines of the grid carry round amounts. */
function steps(low: number, high: number): number[] {
  const rough = (high - low) / 4 || 1;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * size).find((n) => n >= rough) ?? size * 10);
  const first = Math.floor(low / step);
  return Array.from({ length: Math.ceil(high / step) - first + 1 }, (_, i) => (first + i) * step);
}

const short = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const SERIES = [
  { key: "catering", name: "Catering", fill: "bg-catering" },
  { key: "snacks", name: "Snacks", fill: "bg-snacks" },
] as const;

/** Money per day or month: catering and snacks on top of each other, refunds below the line. The table beneath holds the same numbers. */
export function MoneyChart({ rows, title, nameOf, tickOf }: { rows: MoneyRow[]; title: string; nameOf: (period: string) => string; tickOf: (period: string) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const above = (r: MoneyRow) => Math.max(0, r.catering) + Math.max(0, r.snacks);
  const below = (r: MoneyRow) => Math.min(0, r.catering) + Math.min(0, r.snacks);
  const ticks = steps(Math.min(0, ...rows.map(below)), Math.max(1, ...rows.map(above)));
  const [low, high] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  const every = Math.ceil(rows.length / 6);
  const shown = active === null ? undefined : rows[active];
  const total = rows.reduce((sum, r) => sum + r.catering + r.snacks, 0);
  return (
    <figure className="rounded-lg border border-line bg-white p-4 sm:p-6">
      <figcaption className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <span className="text-lg font-semibold">
          {title}: {rupees(total)}
        </span>
        <span className="flex gap-5">
          {SERIES.map(({ key, name, fill }) => (
            <span key={key} className="flex items-center gap-2">
              <span aria-hidden className={`size-3 rounded-sm ${fill}`} />
              {name}
            </span>
          ))}
        </span>
      </figcaption>
      <div role="img" aria-label={`${title}, ${rows.length} columns. The table below has every amount.`} className="relative mr-1 ml-12 h-56" onPointerLeave={() => setActive(null)}>
        {ticks.map((tick) => (
          <div key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? "border-muted" : "border-line"}`} style={{ bottom: `${at(tick)}%` }}>
            <span className="absolute right-full -translate-y-1/2 pr-2 text-sm whitespace-nowrap text-muted">{short.format(tick)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {rows.map((row, i) => (
            <div key={row.period} className={`relative min-w-0 grow basis-0 ${active === i ? "bg-sand/70" : ""}`} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
              <Stack row={row} side="above" at={at} />
              <Stack row={row} side="below" at={at} />
            </div>
          ))}
        </div>
        {shown && active !== null && (
          <div className={`pointer-events-none absolute -top-2 z-10 rounded-md border border-line bg-white px-3 py-2 shadow-lg ${active < rows.length / 2 ? "" : "-translate-x-full"}`} style={{ left: `${((active + (active < rows.length / 2 ? 1 : 0)) / rows.length) * 100}%` }}>
            <p className="font-semibold whitespace-nowrap">{nameOf(shown.period)}</p>
            {SERIES.map(({ key, name, fill }) => (
              <p key={key} className="flex items-center gap-2 whitespace-nowrap">
                <span className={`size-2.5 rounded-sm ${fill}`} />
                {name} <span className="ml-auto pl-3">{rupees(shown[key])}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <div aria-hidden className="mt-2 mr-1 ml-12 flex h-5 text-sm text-muted">
        {rows.map((row, i) => (
          <span key={row.period} className="relative min-w-0 grow basis-0">
            {i % every === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{tickOf(row.period)}</span>}
          </span>
        ))}
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer py-1 font-semibold text-green">Show as a table</summary>
        <div tabIndex={0} role="region" aria-label={`${title}, table`} className="mt-2 max-h-80 overflow-auto">
          <table className="w-full text-right">
            <thead className="text-muted">
              <tr>
                <th scope="col" className="py-1.5 text-left font-medium">Period</th>
                <th scope="col" className="font-medium">Catering</th>
                <th scope="col" className="font-medium">Snacks</th>
                <th scope="col" className="font-medium">Together</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={r.period} className="border-t border-line">
                  <th scope="row" className="py-1.5 text-left font-normal">{nameOf(r.period)}</th>
                  <td>{rupees(r.catering)}</td>
                  <td>{rupees(r.snacks)}</td>
                  <td>{rupees(r.catering + r.snacks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Stack({ row, side, at }: { row: MoneyRow; side: "above" | "below"; at: (value: number) => number }) {
  const parts = SERIES.map(({ key, fill }) => ({ key, fill, value: side === "above" ? Math.max(0, row[key]) : Math.min(0, row[key]) })).filter((part) => part.value !== 0);
  let reached = 0;
  return parts.map(({ key, fill, value }, i) => {
    const [from, to] = [reached, reached + value];
    reached = to;
    const isLast = i === parts.length - 1;
    const round = isLast ? (side === "above" ? "rounded-t-sm" : "rounded-b-sm") : "";
    // The gap keeps the two colours apart for readers who cannot tell them by hue.
    const gap = i === 0 ? "" : side === "above" ? "border-b-2 border-white" : "border-t-2 border-white";
    return <div key={key} className={`absolute left-1/2 w-[70%] max-w-6 -translate-x-1/2 ${fill} ${round} ${gap}`} style={{ bottom: `${at(Math.min(from, to))}%`, height: `${Math.abs(at(to) - at(from))}%` }} />;
  });
}
