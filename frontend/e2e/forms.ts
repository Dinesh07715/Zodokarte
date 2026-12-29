import { expect, type Page } from "@playwright/test";
import { enterCode } from "./sign-in";

/** Nothing on an admin page is still to come. */
export const isLoaded = (page: Page) => expect(page.locator("[data-loading]").filter({ visible: true })).toHaveCount(0);

/** A delivery slot of a meal in the booking form. */
export async function chooseSlot(page: Page, meal: "Lunch" | "Dinner" = "Lunch") {
  await page.getByRole("radio", { name: meal === "Lunch" ? "12:00 pm to 12:30 pm" : "7:00 pm to 8:00 pm" }).check();
}
/** From the event details to the next step. */
export const continueBooking = (page: Page) => page.getByRole("button", { name: "Continue", exact: true }).click();

/** Whether the API offers breakfast. The same version packs large orders in boxes. */
export async function hasBreakfast(page: Page): Promise<boolean> {
  const { deliverySlots } = (await (await page.request.get("/api/v1/bookings/window")).json()) as { deliverySlots: object };
  return "BREAKFAST" in deliverySlots;
}

/** The checkout form, for somebody who is not signed in. */
export async function fillCheckout(page: Page, phone: string) {
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("I accept the cancellation policy").check();
}

/** Reviews the order and signs in there. Everything is still in place afterwards. */
export async function signInToOrder(page: Page, phone: string) {
  await page.getByRole("button", { name: "Review your order" }).click();
  await expect(page.getByRole("heading", { name: "Review and place order" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Sign in or create an account" })).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toHaveValue(phone);
  await enterCode(page, phone);
  await expect(page.getByRole("button", { name: /^Place order for/ })).toBeEnabled();
}
