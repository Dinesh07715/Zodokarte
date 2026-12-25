import type { ReactNode } from "react";
import { dateTime } from "@/lib/format";

export const DetailBlock = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t border-line pt-6">
    <h2 className="mb-3 text-2xl text-green">{title}</h2>
    {children}
  </section>
);

export function Timeline<S extends string>({ entries, names }: { entries: { status: S; note: string | null; at: string }[]; names: Record<S, string> }) {
  return (
    <ol className="border-l-2 border-spice pl-6">
      {entries.map((entry, i) => (
        <li key={i} className="relative pb-5 last:pb-0">
          <span aria-hidden className={`absolute top-1.5 -left-[1.95rem] size-3 rounded-full ${i === entries.length - 1 ? "bg-green" : "bg-spice"}`} />
          <p className="font-semibold">{names[entry.status]}</p>
          <p className="text-muted">{dateTime(entry.at)}</p>
          {entry.note && <p>{entry.note}</p>}
        </li>
      ))}
    </ol>
  );
}
