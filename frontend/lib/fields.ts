import { z } from "zod";

export const requiredText = (message: string, max: number) => z.string().trim().min(1, message).max(max);
export const optionalText = (max: number) => z.string().trim().max(max);

export const pincodeText = z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code.");

export const optionalEmail = z.union([z.literal(""), z.email("Enter a valid email address, or leave this empty.")]);

/** Contact and address, asked alike for events and for snacks. */
export const contactFields = {
  name: requiredText("Enter your name.", 100),
  phone: z.string().trim().regex(/^(\+?91[\s-]?|0)?[6-9](\s?\d){9}$/, "Enter a 10-digit Indian mobile number."),
  email: z.email("Enter your email address."),
  addressLine: requiredText("Enter the address for delivery.", 500),
  landmark: optionalText(200),
  city: requiredText("Enter the city.", 100),
  state: optionalText(100),
};
