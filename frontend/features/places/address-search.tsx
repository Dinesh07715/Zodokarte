"use client";

import { useMutation } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { inputClass } from "@/components/form";
import { errorText } from "@/lib/browser-api";
import { choosePlace, MIN_LETTERS, usePlacesStatus, useSuggestions, type Place, type Suggestion } from "./api";

/**
 * Real addresses while typing. It only fills in the form: every field below it can be typed
 * by hand, so nothing is lost when no maps provider is connected or it does not answer.
 */
export function AddressSearch({ onChoose }: { onChoose: (place: Place) => void }) {
  const status = usePlacesStatus();
  return status.data?.isAvailable ? <SearchBox onChoose={onChoose} /> : null;
}

function SearchBox({ onChoose }: { onChoose: (place: Place) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // One search, from the first letter to the choice, is billed together.
  const [session, setSession] = useState(() => crypto.randomUUID());
  const query = useSuggestions(text, session, isOpen);
  const choose = useMutation({
    mutationFn: (suggestion: Suggestion) => choosePlace(suggestion, session),
    onSuccess: onChoose,
    onSettled: () => setSession(crypto.randomUUID()),
  });

  const isLongEnough = text.trim().length >= MIN_LETTERS;
  const options = isOpen && isLongEnough ? (query.data ?? []) : [];
  const error = choose.error ?? (isLongEnough ? query.error : null);

  const pick = (suggestion: Suggestion) => {
    setText([suggestion.title, suggestion.detail].filter(Boolean).join(", "));
    setIsOpen(false);
    setActive(-1);
    choose.mutate(suggestion);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") return setIsOpen(false);
    if (event.key === "Enter") {
      // Enter chooses; it must never send the whole form from here.
      event.preventDefault();
      const chosen = options[active];
      if (chosen) pick(chosen);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setIsOpen(true);
    if (options.length > 0) setActive((active + (event.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) + options.length) % options.length);
  };

  let message = "";
  if (choose.isPending) message = "Filling in the address…";
  else if (choose.isSuccess && !isOpen) message = "We filled in the address below. Please check it, and add your house or flat number.";
  else if (options.length > 0) message = `${options.length} ${options.length === 1 ? "address" : "addresses"} found.`;
  else if (isOpen && isLongEnough && query.isSuccess) message = "No match. Try fewer words, or type the address below.";

  return (
    <div className="relative sm:col-span-2">
      <label htmlFor={id} className="mb-1 block font-medium">
        Search for your address
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
        aria-describedby={`${id}-status`}
        placeholder="Building, street or area"
        className={inputClass}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setIsOpen(true);
          setActive(-1);
          choose.reset();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setIsOpen(false)}
      />
      <div hidden={options.length === 0} className="absolute inset-x-0 top-20 z-10 overflow-hidden rounded-md border border-muted bg-white shadow-lg">
        <ul id={`${id}-list`} role="listbox" aria-label="Matching addresses">
          {options.map((option, i) => (
            <li
              key={option.placeId}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keeps the focus in the field, so that a tap is not lost to closing the list.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pick(option)}
              className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-sand aria-selected:bg-sand"
            >
              <MapPin aria-hidden size={20} className="mt-0.5 shrink-0 text-terracotta" />
              <span className="min-w-0">
                <span className="block font-medium">{option.title}</span>
                <span className="block text-muted">{option.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-3 py-1.5 text-right text-sm text-muted">Google Maps</p>
      </div>
      <p id={`${id}-status`} role="status" className="mt-1 text-muted">
        {message}
      </p>
      {error && <p role="alert" className="font-medium text-terracotta">{errorText(error)}</p>}
    </div>
  );
}
