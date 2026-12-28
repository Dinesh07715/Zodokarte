import type { ReactNode } from "react";

/** The parts of placeholders, for the website and the admin pages alike. `LoadingArea` shows them, hidden from screen readers. */

/** One line of text, or with other classes anything else. */
export const Bar = ({ className = "w-full" }: { className?: string }) => <span className={`skeleton block ${/\bh-/.test(className) ? "" : "h-4"} ${className}`} />;
export const times = <T,>(count: number, render: (i: number) => T) => Array.from({ length: count }, (_, i) => render(i));
const WIDTHS = ["w-3/4", "w-1/2", "w-5/6", "w-2/3"];
export const widthOf = (i: number) => WIDTHS[i % WIDTHS.length];

export const Lines = ({ count = 2 }: { count?: number }) => <div className="space-y-2.5 py-1">{times(count, (i) => <Bar key={i} className={widthOf(i)} />)}</div>;
export const Title = ({ className = "w-48" }: { className?: string }) => <Bar className={`mb-4 h-7 max-w-full ${className}`} />;
export const ButtonBar = ({ className = "w-32" }: { className?: string }) => <Bar className={`h-12 ${className}`} />;
export const Field = ({ className = "" }: { className?: string }) => (
  <div className={className}>
    <Bar className="mb-2 w-32" />
    <Bar className="h-12 w-full" />
  </div>
);
export const Card = ({ children }: { children: ReactNode }) => <div className="space-y-4 rounded-lg bg-sand p-6">{children}</div>;
/** Names on the left, as in the lists of details. */
export const Pairs = ({ count }: { count: number }) => (
  <div className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-4 py-1">
    {times(count, (i) => (
      <div key={i} className="contents">
        <Bar className="w-20" />
        <Bar className={widthOf(i)} />
      </div>
    ))}
  </div>
);
/** Amounts on the right, and the total below a line. */
export const Amounts = ({ count = 3 }: { count?: number }) => (
  <div className="space-y-4 py-1">
    {times(count, (i) => (
      <div key={i} className="flex justify-between gap-6">
        <Bar className={i % 2 ? "w-1/3" : "w-1/2"} />
        <Bar className="w-16" />
      </div>
    ))}
    <div className="flex justify-between gap-6 border-t border-line pt-4">
      <Bar className="h-6 w-20" />
      <Bar className="h-6 w-24" />
    </div>
    <Bar className="w-3/5" />
  </div>
);
export const Progress = () => (
  <div className="space-y-6 border-l-2 border-line pl-6">
    {times(3, (i) => (
      <div key={i} className="relative space-y-2.5">
        <Bar className="absolute top-0.5 -left-[1.95rem] size-3 h-3 rounded-full!" />
        <Bar className="w-36" />
        <Bar className="w-48" />
      </div>
    ))}
  </div>
);
/** A list with a name and a line below, and perhaps a button on the right. */
export const SimpleRowsSkeleton = ({ count = 5, withButton }: { count?: number; withButton?: boolean }) => (
  <div className="divide-y divide-line">
    {times(count, (i) => (
      <div key={i} className="flex items-center justify-between gap-6 py-4">
        <div className="min-w-0 grow space-y-2.5">
          <Bar className="h-5 w-full max-w-48" />
          <Bar className={widthOf(i)} />
        </div>
        {withButton && <ButtonBar className="w-28 shrink-0" />}
      </div>
    ))}
  </div>
);
export const FieldsSkeleton = ({ count = 4 }: { count?: number }) => (
  <div className="space-y-5">
    <div className="grid gap-5 sm:grid-cols-2">{times(count, (i) => <Field key={i} />)}</div>
    <ButtonBar />
  </div>
);
