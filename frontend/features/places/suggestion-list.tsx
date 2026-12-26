import { MapPin } from "lucide-react";
import type { ReactNode } from "react";

/** The option an arrow key leads to, going round at both ends. */
export const nextActive = (key: "ArrowDown" | "ArrowUp", active: number, count: number) => (active + (key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) + count) % count;

interface SuggestionListProps {
  /** Of the field above. It names the list `${id}-list` and its options `${id}-0`, `${id}-1`… */
  id: string;
  options: { key: string; title: string; detail: string; choose: () => void }[];
  active: number;
  /** Who found the addresses, as their terms require. */
  credit: ReactNode;
  /** What to do when none of them is the right one. */
  otherwise?: ReactNode;
}

/** Addresses to choose from, over whatever stands below the field. */
export const SuggestionList = ({ id, options, active, credit, otherwise }: SuggestionListProps) => (
  // Keeps the focus in the field, so that a tap is not lost to closing the list.
  <div hidden={options.length === 0} onPointerDown={(event) => event.preventDefault()} className="absolute inset-x-0 top-20 z-10 overflow-hidden rounded-md border border-muted bg-white shadow-lg">
    <ul id={`${id}-list`} role="listbox" aria-label="Matching addresses">
      {options.map((option, i) => (
        <li key={option.key} id={`${id}-${i}`} role="option" aria-selected={i === active} onClick={option.choose} className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-sand aria-selected:bg-sand">
          <MapPin aria-hidden size={20} className="mt-0.5 shrink-0 text-terracotta" />
          <span className="min-w-0">
            <span className="block font-medium">{option.title}</span>
            <span className="block text-muted">{option.detail}</span>
          </span>
        </li>
      ))}
    </ul>
    {otherwise && <div className="border-t border-line px-3">{otherwise}</div>}
    <p className="border-t border-line px-3 py-1.5 text-right text-sm text-muted">{credit}</p>
  </div>
);
