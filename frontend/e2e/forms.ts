import { expect, type Page } from "@playwright/test";
import { enterCode } from "./sign-in";

const TIMES = { Lunch: ["11:00 am", "12:00 pm", "1:00 pm"], Dinner: ["6:30 pm", "7:00 pm", "8:00 pm"] };

/** Ordinary times for a meal in the booking form. */
export async function chooseTimes(page: Page, meal: keyof typeof TIMES = "Lunch") {
  const [start, arrival, serving] = TIMES[meal] as [string, string, string];
  await page.getByLabel("Event starts at").selectOption(start);
  await page.getByLabel("Food should arrive at").selectOption(arrival);
  await page.getByLabel("Food is served at").selectOption(serving);
}

/** The checkout form, for somebody who is not signed in. */
export async function fillCheckout(page: Page, phone: string) {
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("I accept the cancellation policy").check();
}

/** Asks for the order, signs in when told to, and is back at the same form. */
export async function signInToOrder(page: Page, phone: string) {
  await page.getByRole("button", { name: /^Place order for/ }).click();
  await expect(page.getByRole("heading", { name: "Sign in to place your order" })).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toHaveValue(phone);
  await enterCode(page, phone);
  await expect(page.getByRole("button", { name: /^Place order for/ })).toBeEnabled();
}
