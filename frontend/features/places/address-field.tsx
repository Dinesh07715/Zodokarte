"use client";

import { useId, useState, type ChangeEvent, type ComponentProps, type FocusEvent, type KeyboardEvent } from "react";
import { TextField } from "@/components/form";
import { RequestError } from "@/lib/browser-api";
import { isArea, MIN_LETTERS, type AddressOption, type Near, type Place } from "./api";
import { GeoapifyError, useGeoapify } from "./geoapify";
import { useGoogle } from "./google";
import { useMapsProvider } from "./provider";
import { nextActive, SuggestionList } from "./suggestion-list";

export interface AddressFieldProps extends ComponentProps<typeof TextField> {
  /** `house` is what the customer had typed before the street, such as "Flat 402". Answers with null where the place could not be found. */
  onChoose: (option: AddressOption, house: string) => Promise<Place | null>;
  near?: Near;
  /** Without it there is no map to go to. */
  onOpenMap?: () => void;
}

/**
 * The address field of a form, which suggests real addresses while typing. Suggestions only help:
 * without a provider, an answer or a match it is the plain field it looks like.
 */
export function AddressField({ onChoose, near, onOpenMap, ...field }: AddressFieldProps) {
  const { provider } = useMapsProvider();
  return provider ? <SuggestingField provider={provider} onChoose={onChoose} near={near} onOpenMap={onOpenMap} {...field} /> : <TextField {...field} />;
}

/**
 * "Flat 402", "H.No 1-2-3/4", "#12", "12/A" or "3rd floor": nothing but numbers and the words for them.
 * Not "Sector 62", "8th Main" or a PIN code, and not "3 Star Hostel" or "No 1 Boys Hostel", which are names to look up.
 */
const HOUSE = /^(?=.*\d)(?:\s*(?:flat|house|door|plot|villa|apartment|apt|unit|shop|room|office|block|tower|wing|floor|no|[hd]\s?\.?\s?no|\d+(?:st|nd|rd|th)(?=\s+floor)|#?[a-z]?-?\d[\d/-]*[a-z]?|[a-z])\b[.:,-]*)+$/i;

/** "Flat 402, Test Towers": maps know the building and not the flat, so only the rest is looked up. */
function splitHouse(text: string) {
  const [, house, rest] = /^([^,]*\d[^,]*),\s*(.{3,})$/.exec(text) ?? [];
  return house && rest && HOUSE.test(house) && !/^[1-9]\d{5}$/.test(house.trim()) ? { house: house.trim(), street: rest } : { house: "", street: text };
}

function SuggestingField({ provider, onChoose, near, onOpenMap, className = "", hint, onChange, onBlur, ...field }: AddressFieldProps & { provider: "google" | "geoapify" }) {
  const id = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  /** The id and not the position, which changes when more addresses arrive. */
  const [activeId, setActiveId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Place | null>(null);
  const [state, setState] = useState<"idle" | "choosing" | "failed">("idle");
  const [session, setSession] = useState(() => crypto.randomUUID());
  const { house, street } = splitHouse(text);
  // Adding a flat number in front of the chosen address is no new search.
  const isSearching = isOpen && street.trim().length >= MIN_LETTERS && street.trim() !== chosen?.addressLine;
  // Only one of them asks.
  const geoapify = useGeoapify(street, isSearching && provider === "geoapify", near);
  const google = useGoogle(street, session, isSearching && provider === "google", near);
  const query = provider === "google" ? google : geoapify;
  const options = isSearching ? (query.data ?? []) : [];
  const active = options.findIndex((option) => option.id === activeId);

  const pick = async (option: AddressOption) => {
    setIsOpen(false);
    setActiveId(null);
    setState("choosing");
    const place = await onChoose(option, house);
    setState(place ? "idle" : "failed");
    if (place) setChosen(place);
    setSession(crypto.randomUUID());
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") return setIsOpen(false);
    if (options.length === 0) return;
    const option = options[active];
    if (event.key === "Enter" && option) {
      event.preventDefault();
      void pick(option);
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setActiveId(options[nextActive(event.key, active, options.length)]?.id ?? null);
  };

  const isUnknown = isSearching && !query.isFetching && !!query.data && options.length === 0;
  const openMap = onOpenMap && (
    <button
      type="button"
      // Leaving the field would close this before the tap counts.
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => {
        setIsOpen(false);
        onOpenMap();
      }}
      className="min-h-12 text-left font-semibold text-green underline"
    >
      Can’t find it? Place the pin on the map
    </button>
  );

  let message = hint;
  if (isSearching && query.isFetching) message = options.length > 0 ? "Looking for more addresses…" : "Looking for addresses…";
  else if (isSearching && query.isError) message = (query.error instanceof GeoapifyError || query.error instanceof RequestError) && query.error.status === 429 ? "Address search is very busy. Please type your address, or try again in a minute." : "Address suggestions are not available right now. Please type your address.";
  else if (options.length > 0) message = `${options.length} ${options.length === 1 ? "address" : "addresses"} found.`;
  else if (isUnknown) message = `No match. Try the street, area or PIN code, ${onOpenMap ? "or place the pin on the map" : "or type your address"}. What you typed stays.`;
  else if (state === "choosing") message = "Filling in the address…";
  else if (state === "failed") message = "We could not look that address up right now. Please type it.";
  else if (!isOpen && chosen && isArea(chosen)) message = `That is the area only. Please add your house, building and street${onOpenMap ? " and move the pin to your entrance" : ""}.`;
  else if (!isOpen && chosen?.pincode) message = "Please check the address, and add your house or flat number.";

  return (
    <div className={`relative ${className}`}>
      <TextField
        {...field}
        hint={<span role="status">{message}</span>}
        role="combobox"
        // The browser's own list would cover ours.
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          setText(event.target.value);
          setState("idle");
          setIsOpen(true);
          setActiveId(null);
          onChange?.(event);
        }}
        onBlur={(event: FocusEvent<HTMLInputElement>) => {
          setIsOpen(false);
          onBlur?.(event);
        }}
        onKeyDown={onKeyDown}
      />
      {isUnknown && openMap}
      <SuggestionList
        id={id}
        otherwise={openMap}
        options={options.map((option) => ({ key: option.id, title: option.title, detail: option.detail, choose: () => void pick(option) }))}
        active={active}
        credit={provider === "google" ? "Google Maps" : (
          <>
            Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer" className="underline">Geoapify</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap</a> contributors
          </>
        )}
      />
    </div>
  );
}
