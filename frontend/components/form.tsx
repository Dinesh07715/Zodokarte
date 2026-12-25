"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { errorText } from "@/lib/browser-api";

const buttonStyles = {
  primary: "bg-green text-white hover:bg-charcoal",
  secondary: "border border-green text-green hover:bg-green hover:text-white",
  danger: "border border-terracotta text-terracotta hover:bg-terracotta hover:text-white",
};

export function Button({ variant = "primary", busy, className = "", children, ...props }: ComponentProps<"button"> & { variant?: keyof typeof buttonStyles; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={`inline-flex min-h-12 items-center justify-center rounded-md px-6 py-2.5 font-semibold transition-colors disabled:pointer-events-none disabled:border-transparent disabled:bg-line disabled:text-charcoal ${buttonStyles[variant]} ${className}`}
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}

export const inputClass = "block min-h-12 w-full rounded-md border border-muted bg-white px-3 py-2 text-lg aria-invalid:border-2 aria-invalid:border-terracotta";

type FieldProps = { label: string; hint?: ReactNode; error?: string; className?: string };

function Field({ label, hint, error, className, children }: FieldProps & { children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
      {hint && <p id={`${id}-hint`} className="mt-1 text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1 font-medium text-terracotta">{error}</p>}
    </div>
  );
}

export const TextField = ({ label, hint, error, className, ...props }: FieldProps & ComponentProps<"input">) => (
  <Field {...{ label, hint, error, className }}>{(aria) => <input type="text" {...props} {...aria} className={inputClass} />}</Field>
);

export const TextArea = ({ label, hint, error, className, ...props }: FieldProps & ComponentProps<"textarea">) => (
  <Field {...{ label, hint, error, className }}>{(aria) => <textarea rows={4} {...props} {...aria} className={inputClass} />}</Field>
);

export const Select = ({ label, hint, error, className, ...props }: FieldProps & ComponentProps<"select">) => (
  <Field {...{ label, hint, error, className }}>{(aria) => <select {...props} {...aria} className={inputClass} />}</Field>
);

export const Checkbox = ({ label, error, ...props }: { label: ReactNode; error?: string } & ComponentProps<"input">) => (
  <div>
    <label className="flex min-h-12 items-start gap-3 py-2">
      <input type="checkbox" {...props} aria-invalid={error ? true : undefined} className="mt-1 size-5 shrink-0 accent-green" />
      <span>{label}</span>
    </label>
    {error && <p className="font-medium text-terracotta">{error}</p>}
  </div>
);

/** Announced by screen readers when it appears. */
export const ErrorNotice = ({ error, children }: { error: unknown; children?: ReactNode }) =>
  error ? (
    <div role="alert" className="rounded-md border-l-4 border-terracotta bg-white p-4 font-medium">
      <p>{errorText(error)}</p>
      {children}
    </div>
  ) : null;

export const Loading = ({ children = "Loading…" }: { children?: ReactNode }) => (
  <p role="status" className="py-6 text-lg text-muted">
    {children}
  </p>
);
