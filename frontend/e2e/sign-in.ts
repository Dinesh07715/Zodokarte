import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

const { API_LOG, STAFF_EMAIL, STAFF_PASSWORD } = process.env;
export const canSignIn = !!API_LOG && !!STAFF_EMAIL && !!STAFF_PASSWORD;

export const newPhone = () => `9${String(randomInt(1e9)).padStart(9, "0")}`;

export async function enterCode(page: Page, phone: string, submit = "Verify") {
  const log = () => readFileSync(API_LOG!, "utf8");
  const before = log().length; // A number may have had a code earlier.
  const number = page.getByRole("textbox", { name: "Mobile number" });
  if (submit === "Verify") {
    // On the sign-in page a button opens the number's own screen. Elsewhere the number is asked for in place.
    const choose = page.getByRole("button", { name: "Continue with mobile number" });
    await expect(choose).toBeVisible();
    if (!(await number.isVisible())) await choose.click();
  }
  await number.fill(phone);
  await page.getByRole("button", { name: /^(Send code|Continue|Continue with mobile number)$/ }).click();
  await expect(page.getByText("The code is in the API log")).toBeVisible();
  let code: string | undefined;
  await expect(() => {
    code = new RegExp(`\\+91${phone}: (\\d{6})`).exec(log().slice(before))?.[1];
    expect(code).toBeDefined();
  }).toPass({ timeout: 5000 });
  await page.getByLabel("6-digit code").fill(code!);
  await page.getByRole("button", { name: submit }).click();
}

export async function staffSignIn(page: Page) {
  await page.getByLabel("Email").fill(STAFF_EMAIL!);
  await page.getByLabel("Password").fill(STAFF_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
}
