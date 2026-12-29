"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";

const buttonClass = "grid place-items-center text-green hover:bg-sand disabled:pointer-events-none disabled:text-line";

/** A number with − and +. Typed values count once the field is left or Enter is pressed. */
export function Quantity({ label, name, value, disabled, isSmall, onChange }: { label: string; /** What is counted, where a page has several of these. */ name?: string; value: number; disabled?: boolean; isSmall?: boolean; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const typed = Number(draft);
    if (draft !== null && Number.isInteger(typed) && typed >= 1 && typed <= 1000 && typed !== value) onChange(typed);
    setDraft(null);
  };
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-muted bg-white">
      <button type="button" aria-label={name ? `Fewer ${name}` : "One less"} disabled={disabled || value <= 1} onClick={() => onChange(value - 1)} className={`${buttonClass} ${isSmall ? "h-11 w-7" : "size-12"}`}>
        <Minus aria-hidden size={18} />
      </button>
      <input
        inputMode="numeric"
        aria-label={name ? label : "Quantity"}
        value={draft ?? value}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          commit();
        }}
        className={isSmall ? "w-7 text-center" : "w-14 text-center text-lg"}
      />
      <button type="button" aria-label={name ? `More ${name}` : "One more"} disabled={disabled || value >= 1000} onClick={() => onChange(value + 1)} className={`${buttonClass} ${isSmall ? "h-11 w-7" : "size-12"}`}>
        <Plus aria-hidden size={18} />
      </button>
    </div>
  );
}
