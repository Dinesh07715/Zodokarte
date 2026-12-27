"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@/components/form";
import { AddressSearch } from "./address-search";
import type { Place } from "./api";
import { addressAt, hasGeoapify, HYDERABAD } from "./geoapify";
import { GOOD, locate, metres, USABLE, zoomFor, type LocateProblem, type Reading } from "./locate";
import { PlaceMap, type MapPoint } from "./place-map";

export interface Chosen {
  addressLine: string;
  placeId?: string;
  /** null: the maps do not know it. */
  pincode: string | null;
  latitude?: number;
  longitude?: number;
  zoom?: number;
  /** The place itself was pointed out, by the customer or the device, and not an address that has a place. */
  isPinned?: boolean;
  /** Only the device's rough idea. It counts once the customer moves or confirms the pin. */
  isUnsure?: boolean;
  isConfirmed?: boolean;
}

interface Form {
  /** Fills in the fields. The PIN code decides whether and for how much we deliver, so it always goes along. */
  onChoose: (place: Place) => void;
  getAddressLine: () => string;
  /** As it stands in the form now. */
  pincode: string;
}

/** Long enough for a second push at the map, so that each move is not looked up. */
const SETTLE_MS = 600;
/** Metres. Further than this, the nearest address on the map is probably somebody else's. */
const NEARBY = 50;
/** Below this the map shows a whole town, whose middle is nobody's entrance. */
const STREET_ZOOM = 15;
const PROBLEMS: Record<LocateProblem, string> = {
  denied: "Your browser does not let this website see your location. Allow it in the browser's settings and try again, or search for the address, or place the pin on the map.",
  unavailable: "Your device could not find its position. Turn on location (GPS) and try again, or search for the address, or place the pin on the map.",
  timeout: "Finding your position took too long. Move near a window or turn on location (GPS) and try again, or search for the address, or place the pin on the map.",
};
const join = (...parts: string[]) => parts.filter(Boolean).join(", ");

/**
 * What a form needs besides its fields to know the exact place: a search, a map with a pin,
 * and the house number that no map knows. A point that came with an address counts only as long as
 * the form still holds that address and its PIN code. A pin counts as long as it stands there.
 */
export function useChosenPlace(initial: Chosen | undefined, { onChoose, getAddressLine, pincode }: Form) {
  const [chosen, setChosen] = useState<Chosen | undefined>(initial);
  const [isSearched, setIsSearched] = useState(false);
  const [house, setHouse] = useState("");
  const [isMapOpen, setIsMapOpen] = useState(false);
  /** What the device said last. Its circle stays on the map while the pin is moved. */
  const [reading, setReading] = useState<Reading>();
  const [isLocating, setIsLocating] = useState(false);
  const [problem, setProblem] = useState<LocateProblem>();
  /** The address at the pin, when the customer's own words stay in the field. */
  const [nearby, setNearby] = useState("");
  /** The address as the pin wrote it. Only that, or an empty field, may be written over. */
  const fromPin = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopLocating = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopLocating.current?.();
    },
    [],
  );

  /** The pin has moved, and its address is not asked for yet. */
  const [isSettling, setIsSettling] = useState(false);
  const look = useMutation({ mutationFn: addressAt });
  /** Whatever was going on is about another place now. */
  const reset = () => {
    clearTimeout(timer.current);
    stopLocating.current?.();
    setIsLocating(false);
    setProblem(undefined);
    setIsSettling(false);
    look.reset();
    setNearby("");
  };
  const stopLooking = () => {
    reset();
    setReading(undefined);
    fromPin.current = "";
  };
  const write = (place: Place) => {
    fromPin.current = place.addressLine;
    onChoose(place);
  };
  const lookUp = (point: MapPoint) =>
    look.mutate(point, {
      onSuccess: (found) => {
        if (!found) return;
        const { place } = found;
        // The pin stays exactly where it is, wherever the map has the address.
        setChosen((before) => ({ ...before, ...place, zoom: point.zoom }));
        const typed = getAddressLine().trim();
        if (typed === "" || typed === fromPin.current) return write(place);
        onChoose({ ...place, addressLine: typed });
        if (!typed.includes(place.addressLine)) setNearby(place.addressLine);
      },
    });
  const pinAt = (point: MapPoint, how: Pick<Chosen, "isUnsure" | "isConfirmed">) =>
    setChosen((before) => ({ addressLine: "", pincode: null, ...before, placeId: undefined, ...point, isPinned: true, isUnsure: false, isConfirmed: false, ...how }));
  const movePin = (point: MapPoint) => {
    reset();
    setIsMapOpen(true);
    pinAt(point, {});
    setIsSettling(true);
    timer.current = setTimeout(() => {
      setIsSettling(false);
      lookUp(point);
    }, SETTLE_MS);
  };
  const findMe = () => {
    reset();
    setReading(undefined);
    setIsLocating(true);
    stopLocating.current = locate({
      onReading: (best) => {
        setReading(best);
        setIsMapOpen(true);
        pinAt({ latitude: best.latitude, longitude: best.longitude, zoom: zoomFor(best) }, { isUnsure: best.accuracy > USABLE });
      },
      onDone: (best) => {
        setIsLocating(false);
        lookUp({ latitude: best.latitude, longitude: best.longitude, zoom: zoomFor(best) });
      },
      onProblem: (why) => {
        setIsLocating(false);
        setProblem(why);
      },
    });
  };

  const hasPoint = chosen?.latitude !== undefined && chosen.longitude !== undefined;
  const spot = hasPoint ? { latitude: chosen.latitude!, longitude: chosen.longitude!, zoom: chosen.zoom } : null;
  const point: MapPoint | null = spot ?? (isMapOpen ? HYDERABAD : null);
  const confirm = () => {
    if (isLocating && spot) {
      // Good enough for the customer, so there is no need to wait for a better reading.
      reset();
      lookUp(spot);
    }
    setChosen((before) => before && { ...before, isPinned: true, isUnsure: false, isConfirmed: true });
  };
  /** The pin stands where the device put it. */
  const isAtReading = !!reading && !!spot && reading.latitude === spot.latitude && reading.longitude === spot.longitude;
  const canConfirm = !!spot && !chosen?.isConfirmed && !isSettling && (!!chosen?.isPinned || (!!chosen?.addressLine && (chosen.zoom ?? 17) >= STREET_ZOOM));
  const found = look.data;
  const isLooking = isSettling || look.isPending;
  const otherPincode = chosen?.isPinned && !chosen.isUnsure && chosen.pincode && /^[1-9]\d{5}$/.test(pincode) && pincode !== chosen.pincode ? chosen.pincode : null;

  let message = "";
  if (problem) message = PROBLEMS[problem];
  else if (isLocating) message = reading ? "Looking for a better reading…" : "Finding where you are…";
  else if (chosen?.isConfirmed) message = "You confirmed this location. It goes to the driver.";
  else if (isAtReading && reading.accuracy > USABLE) message = "This is only a rough position, so we do not use it yet. Move near a window or turn on precise location and try again, or move the pin to your entrance.";
  else if (isAtReading) message = reading.accuracy > GOOD ? "Please move the pin to your entrance." : "Please check that the pin is at your entrance, and move it if it is not.";
  else if (chosen?.isPinned) message = "Your pin is set.";
  else if (point) message = "Move the map until the pin is at your entrance.";

  let detected = "";
  if (isLooking) detected = "Looking up the address at the pin…";
  else if (look.isError || (look.isSuccess && !found)) detected = "We could not look up the address at the pin. Please check the address yourself.";
  else if (found) {
    const { place, distance } = found;
    const text = join(place.addressLine, place.city ?? "", place.district ?? "", place.state ?? "", place.pincode ?? "");
    detected = distance > NEARBY ? `Nearest known address, about ${metres(distance)} from the pin: ${text}. Please correct the address yourself.` : `Detected address: ${text}. Please check it, and add your house or flat number.`;
    if (!place.pincode) detected += " The map does not know the PIN code there, so please type it.";
  }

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
        {point && <PlaceMap point={point} reading={reading} onMove={movePin} />}
        <div role="status" className="space-y-1 empty:hidden">
          {isAtReading && <p className="font-medium">Your device says it is accurate to about {metres(reading.accuracy)}, shown as the circle.</p>}
          {message && <p className={problem || (isAtReading && chosen?.isUnsure && !isLocating) ? "font-medium text-terracotta" : ""}>{message}</p>}
          {detected && <p>{detected}</p>}
          {otherPincode && <p className="font-medium text-terracotta">The map has PIN code {otherPincode} at your pin. Please check that both your PIN code and the pin are right.</p>}
        </div>
        {spot && (
          <p className="text-muted">
            Pin: {spot.latitude.toFixed(6)}, {spot.longitude.toFixed(6)}
          </p>
        )}
        {/* Leaving the address field changes the text below it, which would move a button away under the finger. */}
        <div className="flex flex-wrap gap-3" onMouseDown={(event) => event.preventDefault()}>
          {canConfirm && <Button onClick={confirm}>Confirm this location</Button>}
          {nearby && (
            <Button
              variant="secondary"
              onClick={() => {
                if (found) write(found.place);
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
          <Button variant="secondary" disabled={isLocating} onClick={findMe}>
            {problem || (isAtReading && reading.accuracy > USABLE) ? "Try again" : "Use my current location"}
          </Button>
        </div>
      </div>
    ),
    /** The address at the pin is still being looked up. */
    isPending: isLooking || (isLocating && !!reading),
    chosen,
    /** For AddressField. */
    field: {
      /** Results near the customer come first, once their device has said where that is. */
      near: reading,
      /** For places the search does not know. What was typed stays. */
      onOpenMap: () => setIsMapOpen(true),
      /** A suggestion, and the house typed in front of it. */
      onChoose: (place: Place, house: string) => {
        stopLooking();
        setChosen(place);
        onChoose({ ...place, addressLine: join(house, place.addressLine) });
      },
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
      // Maps are often wrong about a PIN code, so correcting it does not move a pin.
      const pin = chosen?.isPinned ? (chosen.isUnsure ? undefined : chosen) : same?.addressLine && address.addressLine.includes(same.addressLine) ? same : undefined;
      // Going back and forth in a form asks for this again: the house comes in front only once.
      const front = isSearched && !address.addressLine.startsWith(`${house.trim()}, `) ? house.trim() : "";
      return {
        ...address,
        addressLine: join(front, address.addressLine),
        placeId: same?.placeId,
        latitude: pin?.latitude,
        longitude: pin?.longitude,
      };
    },
  };
}
