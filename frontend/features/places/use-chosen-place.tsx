"use client";

import { useState } from "react";
import { TextField } from "@/components/form";
import { AddressSearch } from "./address-search";
import type { Place } from "./api";

interface Chosen {
  addressLine: string;
  placeId?: string;
  pincode: string | null;
  latitude?: number;
  longitude?: number;
}

/**
 * The address search for a form, and the house number that Google cannot know.
 * The exact place counts only as long as the PIN code beside it is still the same,
 * and its point on the map only as long as the address still contains what was chosen.
 */
export function useChosenPlace(initial: Chosen | undefined, onChoose: (place: Place) => void) {
  const [chosen, setChosen] = useState<Chosen | undefined>(initial);
  const [isSearched, setIsSearched] = useState(false);
  const [house, setHouse] = useState("");
  return {
    search: (
      <>
        <AddressSearch
          onChoose={(place) => {
            setChosen(place);
            setIsSearched(true);
            onChoose(place);
          }}
        />
        {isSearched && <TextField className="sm:col-span-2" label="House or flat number" hint="And the floor or block, if the driver needs it." maxLength={100} autoComplete="off" value={house} onChange={(e) => setHouse(e.target.value)} />}
      </>
    ),
    /** For AddressField: a suggestion, and the house typed in front of it. */
    choose: (place: Place, house: string) => {
      setChosen(place);
      onChoose({ ...place, addressLine: [house, place.addressLine].filter(Boolean).join(", ") });
    },
    /** Changes to a saved address, or to none. */
    set: (address: Chosen | undefined) => {
      setChosen(address);
      setIsSearched(false);
      setHouse("");
    },
    /** The parts the API keeps: the house in front of the street, and the exact place if it still applies. */
    complete: <T extends { addressLine: string; pincode: string }>(address: T): T & Pick<Chosen, "placeId" | "latitude" | "longitude"> => {
      const same = chosen?.pincode === address.pincode ? chosen : undefined;
      const point = same && address.addressLine.includes(same.addressLine) ? same : undefined;
      return {
        ...address,
        addressLine: [isSearched && house.trim(), address.addressLine].filter(Boolean).join(", "),
        placeId: same?.placeId,
        latitude: point?.latitude,
        longitude: point?.longitude,
      };
    },
  };
}
