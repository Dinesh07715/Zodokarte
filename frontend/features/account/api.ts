import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "@/lib/browser-api";

export const profile = z.object({ name: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable(), googleEmail: z.string().nullable().default(null), /** Missing in the answers of an older API. */ photoUrl: z.url().nullable().default(null), canAddPhoto: z.boolean().default(false) });
export type Profile = z.output<typeof profile>;

const address = z.object({
  id: z.string(),
  label: z.string().optional(),
  name: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  landmark: z.string().optional(),
  city: z.string(),
  state: z.string().optional(),
  pincode: z.string(),
  placeId: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  isDefault: z.boolean(),
});
export type Address = z.output<typeof address>;
export type AddressInput = Omit<Address, "id" | "isDefault">;

export const payments = z.array(
  z.object({
    reference: z.string(),
    purpose: z.enum(["BOOKING_FULL", "BOOKING_ADVANCE", "BOOKING_BALANCE", "ORDER_FULL"]),
    status: z.enum(["PENDING", "SUCCEEDED", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]),
    amount: z.string(),
    refundedAmount: z.string(),
    at: z.string(),
  }),
);
export type Payment = z.output<typeof payments>[number];

const KEY = ["addresses"];
export const useAddresses = (enabled = true) =>
  useQuery({ enabled, queryKey: KEY, queryFn: () => request(z.array(address), "GET", "/account/addresses") });

type Change = { type: "add"; body: AddressInput } | { type: "save"; id: string; body: AddressInput } | { type: "default" | "remove"; id: string };

/** Every change is answered with the whole list. */
export function useAddressChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: Change) => {
      if (change.type === "add") return request(z.array(address), "POST", "/account/addresses", change.body);
      const path = `/account/addresses/${change.id}` as const;
      if (change.type === "save") return request(z.array(address), "PUT", path, change.body);
      return change.type === "default" ? request(z.array(address), "PUT", `${path}/default`) : request(z.array(address), "DELETE", path);
    },
    onSuccess: (list) => queryClient.setQueryData(KEY, list),
    onError: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/** Phone numbers are typed without the country code. */
export const localPhone = (phone: string | null) => phone?.replace(/^\+91/, "") ?? "";
export const addressName = (a: Address) => a.label ?? a.addressLine;
/** The form fields a saved address fills in. */
export const addressFields = (a: Address) => ({ name: a.name, phone: localPhone(a.phone), addressLine: a.addressLine, landmark: a.landmark ?? "", city: a.city, state: a.state ?? "" });
