"use client";

import { useId, useState, type ChangeEvent, type ComponentProps, type FocusEvent, type KeyboardEvent } from "react";
import { TextField } from "@/components/form";
import { MIN_LETTERS, usePlacesStatus, type Place } from "./api";
import type { Reading } from "./locate";
import { GeoapifyError, hasGeoapify, useGeoapify, type GeoapifySuggestion } from "./geoapify";
import { nextActive, SuggestionList } from "./suggestion-list";

interface AddressFieldProps extends ComponentProps<typeof TextField> {
  /** `house` is what the customer had typed before the street, such as "Flat 402". */
  onChoose: (place: Place, house: string) => void;
  near?: Reading;
  onOpenMap: () => void;
}

/**
 * The address field of a form, which suggests real addresses while typing. Suggestions only help:
 * without a key, an answer or a match it is the plain field it looks like.
 */
export function AddressField({ onChoose, near, onOpenMap, ...field }: AddressFieldProps) {
  // Where the API has a maps provider, the form has a search box for it above this field.
  const { data } = usePlacesStatus(false);
  return hasGeoapify && !data?.isAvailable ? <SuggestingField onChoose={onChoose} near={near} onOpenMap={onOpenMap} {...field} /> : <TextField {...field} />;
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

function SuggestingField({ onChoose, near, onOpenMap, className = "", hint, onChange, onBlur, ...field }: AddressFieldProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  /** The id and not the position, which changes when more addresses arrive. */
  const [activeId, setActiveId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Place | null>(null);
  const { house, street } = splitHouse(text);
  // Adding a flat number in front of the chosen address is no new search.
  const isSearching = isOpen && street.trim().length >= MIN_LETTERS && street.trim() !== chosen?.addressLine;
  const query = useGeoapify(street, isSearching, near);
  const options = isSearching ? (query.data ?? []) : [];
  const active = options.findIndex((option) => option.id === activeId);

  const pick = ({ place }: GeoapifySuggestion) => {
    setIsOpen(false);
    setActiveId(null);
    setChosen(place);
    onChoose(place, place.addressLine.split(", ").includes(house) ? "" : house);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") return setIsOpen(false);
    if (options.length === 0) return;
    const option = options[active];
    if (event.key === "Enter" && option) {
      event.preventDefault();
      pick(option);
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setActiveId(options[nextActive(event.key, active, options.length)]?.id ?? null);
  };

  const isUnknown = isSearching && !query.isFetching && !!query.data && options.length === 0;
  const openMap = (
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
  else if (isSearching && query.isError) message = query.error instanceof GeoapifyError && query.error.status === 429 ? "Address search is very busy. Please type your address, or try again in a minute." : "Address suggestions are not available right now. Please type your address.";
  else if (options.length > 0) message = `${options.length} ${options.length === 1 ? "address" : "addresses"} found.`;
  else if (isUnknown) message = "No match. Try the street, area or PIN code, or place the pin on the map. What you typed stays.";
  else if (!isOpen && chosen && !chosen.addressLine) message = "That is the area only. Please add your house, building and street, and move the pin to your entrance.";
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
        options={options.map((option) => ({ key: option.id, title: option.title, detail: option.detail, choose: () => pick(option) }))}
        active={active}
        credit={
          <>
            Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer" className="underline">Geoapify</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap</a> contributors
          </>
        }
      />
    </div>
  );
}
