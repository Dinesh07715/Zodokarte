"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@/components/form";
import { AddressSearch } from "./address-search";
import type { Place } from "./api";
import { addressAt, hasGeoapify, HYDERABAD } from "./geoapify";
import { PlaceMap, type MapPoint } from "./place-map";

export interface Chosen {
  addressLine: string;
  placeId?: string;
  /** null: the maps do not know it. */
  pincode: string | null;
  latitude?: number;
  longitude?: number;
  zoom?: number;
  /** The customer put the pin there. */
  isPinned?: boolean;
}

interface Form {
  /** Fills in the fields. The PIN code decides whether and for how much we deliver, so it always goes along. */
  onChoose: (place: Place) => void;
  getAddressLine: () => string;
}

/** Long enough for a second push at the map, so that each move is not looked up. */
const SETTLE_MS = 600;
const join = (...parts: string[]) => parts.filter(Boolean).join(", ");

/**
 * What a form needs besides its fields to know the exact place: a search, a map with a pin,
 * and the house number that no map knows. The exact place counts only as long as the PIN code
 * beside it is still the same, and a point that came with a suggestion only as long as the
 * address still contains what was chosen.
 */
export function useChosenPlace(initial: Chosen | undefined, { onChoose, getAddressLine }: Form) {
  const [chosen, setChosen] = useState<Chosen | undefined>(initial);
  const [isSearched, setIsSearched] = useState(false);
  const [house, setHouse] = useState("");
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [locating, setLocating] = useState<"no" | "asking" | "failed">("no");
  /** The address at the pin, when the customer's own words stay in the field. */
  const [nearby, setNearby] = useState("");
  /** The address as the pin wrote it. Only that, or an empty field, may be written over. */
  const fromPin = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** The pin has moved, and its address is not asked for yet. */
  const [isSettling, setIsSettling] = useState(false);
  const look = useMutation({ mutationFn: addressAt });
  const stopLooking = () => {
    clearTimeout(timer.current);
    setIsSettling(false);
    look.reset();
    setNearby("");
    fromPin.current = "";
  };
  const write = (place: Place) => {
    fromPin.current = place.addressLine;
    onChoose(place);
  };
  const movePin = (point: MapPoint) => {
    clearTimeout(timer.current);
    look.reset();
    setNearby("");
    setLocating("no");
    setIsMapOpen(true);
    setChosen((before) => ({ addressLine: "", pincode: null, ...before, placeId: undefined, ...point, isPinned: true }));
    setIsSettling(true);
    timer.current = setTimeout(() => {
      setIsSettling(false);
      look.mutate(point, {
        onSuccess: (place) => {
          if (!place) return;
          setChosen({ ...place, zoom: point.zoom, isPinned: true });
          const typed = getAddressLine().trim();
          if (typed === "" || typed === fromPin.current) return write(place);
          onChoose({ ...place, addressLine: typed });
          if (!typed.includes(place.addressLine)) setNearby(place.addressLine);
        },
      });
    }, SETTLE_MS);
  };
  const locate = () => {
    setLocating("asking");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => movePin({ latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)), zoom: 17 }),
      () => setLocating("failed"),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const point: MapPoint | null = chosen?.latitude !== undefined && chosen.longitude !== undefined ? { latitude: chosen.latitude, longitude: chosen.longitude, zoom: chosen.zoom } : isMapOpen ? HYDERABAD : null;
  let message = chosen?.isPinned ? "Your pin is set." : point && "Move the map until the pin is at your entrance.";
  if (locating === "asking") message = "Finding where you are…";
  else if (locating === "failed") message = "Your device did not tell us where you are. Please search for the address, or move the map.";
  else if (isSettling || look.isPending) message = "Looking up the address at the pin…";
  else if (look.isError || (look.isSuccess && !look.data)) message = "Your pin is set, but we could not look up its address. Please check the address yourself.";
  else if (nearby) message = `Your pin is set. The map says: ${nearby}.`;
  else if (look.data) message = look.data.pincode ? "Your pin is set. Please check the address, and add your house or flat number." : "Your pin is set. The map does not know the PIN code there, so please type it.";

  return {
    search: (
      <>
        <AddressSearch
          onChoose={(place) => {
            stopLooking();
            setChosen(place);
            setIsSearched(true);
            onChoose(place);
          }}
        />
        {isSearched && <TextField className="sm:col-span-2" label="House or flat number" hint="And the floor or block, if the driver needs it." maxLength={100} autoComplete="off" value={house} onChange={(e) => setHouse(e.target.value)} />}
      </>
    ),
    /** Goes below the address. Without a key there is no map, and the typed address is all there is. */
    map: hasGeoapify && (
      <div className="space-y-3 sm:col-span-2">
        {point && <PlaceMap point={point} onMove={movePin} />}
        <p role="status" className="empty:hidden">{message}</p>
        {/* Leaving the address field changes the text below it, which would move a button away under the finger. */}
        <div className="flex flex-wrap gap-3" onMouseDown={(event) => event.preventDefault()}>
          {nearby && (
            <Button
              variant="secondary"
              onClick={() => {
                if (look.data) write(look.data);
                setNearby("");
              }}
            >
              Use this address
            </Button>
          )}
          {!point && (
            <Button variant="secondary" onClick={() => setIsMapOpen(true)}>
              Choose on the map
            </Button>
          )}
          <Button variant="secondary" disabled={locating === "asking"} onClick={locate}>
            Use my current location
          </Button>
        </div>
      </div>
    ),
    /** The address at the pin is still being looked up. */
    isPending: isSettling || look.isPending,
    chosen,
    /** For AddressField: a suggestion, and the house typed in front of it. */
    choose: (place: Place, house: string) => {
      stopLooking();
      setChosen(place);
      onChoose({ ...place, addressLine: join(house, place.addressLine) });
    },
    /** Changes to a saved address, or to none. */
    set: (address: Chosen | undefined) => {
      stopLooking();
      setChosen(address);
      setIsMapOpen(false);
      setIsSearched(false);
      setHouse("");
    },
    /** The parts the API keeps: the house in front of the street, and the exact place if it still applies. */
    complete: <T extends { addressLine: string; pincode: string }>(address: T): T & Pick<Chosen, "placeId" | "latitude" | "longitude"> => {
      const same = chosen && (chosen.pincode === null || chosen.pincode === address.pincode) ? chosen : undefined;
      const point = same && (same.isPinned || (same.addressLine && address.addressLine.includes(same.addressLine))) ? same : undefined;
      return {
        ...address,
        addressLine: join(isSearched ? house.trim() : "", address.addressLine),
        placeId: same?.placeId,
        latitude: point?.latitude,
        longitude: point?.longitude,
      };
    },
  };
}
