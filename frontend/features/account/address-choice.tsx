"use client";

import { useState } from "react";
import { Checkbox, ErrorNotice, Select } from "@/components/form";
import { addressName, useAddressChange, type Address, type AddressInput } from "./api";

/**
 * Lets booking and checkout start from a saved address, or keep a new one.
 * The form holds the id of the address picked (or "" for a new one), because the address search changes it too.
 * `keep` saves it if asked to, and answers whether the form may go on.
 */
export function useAddressChoice(addresses: Address[], [pickedId, setPickedId]: [string, (id: string) => void], onPick: (address: Address | undefined) => void) {
  const [isKept, setIsKept] = useState(false);
  const change = useAddressChange();
  const isNew = !addresses.some((a) => a.id === pickedId);

  return {
    isPending: change.isPending,
    keep: async (address: AddressInput) => {
      if (!isNew || !isKept) return true;
      return change.mutateAsync({ type: "add", body: address }).then(
        () => true,
        () => false,
      );
    },
    picker: addresses.length > 0 && (
      <Select
        className="sm:col-span-2"
        label="Saved address"
        value={isNew ? "" : pickedId}
        onChange={(e) => {
          setPickedId(e.target.value);
          onPick(addresses.find((a) => a.id === e.target.value));
        }}
      >
        {addresses.map((a) => (
          <option key={a.id} value={a.id}>
            {addressName(a)}, {a.pincode}
          </option>
        ))}
        <option value="">Another address</option>
      </Select>
    ),
    keeper: isNew && (
      <div className="sm:col-span-2">
        <Checkbox label="Save this address in my account" checked={isKept} onChange={(e) => setIsKept(e.target.checked)} />
        <ErrorNotice error={change.error} />
      </div>
    ),
  };
}
