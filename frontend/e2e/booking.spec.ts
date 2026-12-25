import { expect, test } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { canSignIn, enterCode, newPhone, staffSignIn } from "./sign-in";

/**
 * The whole booking workflow in a real browser. Needs `npm run db:demo`, a staff account
 * and the API's log, where development sign-in codes appear: see the root README.
 */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

test("a customer books a customised menu, and staff confirm it", async ({ page, browser, isMobile }) => {
  test.setTimeout(60_000);
  await page.goto("/catering/book?menu=grand-wedding-spread");
  await page.getByLabel("Number of guests").fill("5");
  await expect(page.getByText("Enter a number from 10 to 200.")).toBeVisible();
  await page.getByLabel("Number of guests").fill("120");
  // Each device books from its own end of next month, so parallel runs do not compete for a place.
  await page.getByRole("button", { name: "Next month" }).click();
  const freeDates = page.getByRole("group").getByRole("button", { disabled: false });
  await expect(freeDates.first()).toBeVisible();
  const day = isMobile ? freeDates.first() : freeDates.last();
  const dayName = (await day.locator("span").first().textContent())!;
  await day.click();
  await expect(page.getByText(`Lunch on ${dayName} for 120 guests`)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Choose a menu" }).click();

  await expect(page.getByRole("radio", { name: /Grand Wedding Spread/ })).toBeChecked();
  await page.getByLabel("Curries: Veg Curry").selectOption({ label: "Guthuvankaya Curry (+₹15 per person)" });
  await page.getByLabel(/Add Sample live counter/).check();
  await expect(page.getByText("₹38,100")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Continue" }).click();

  const phone = newPhone();
  await enterCode(page, phone);
  await expect(page.getByLabel("Mobile number")).toHaveValue(phone);
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Please accept the cancellation policy.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("PIN code").fill("500050");
  await page.getByLabel("Less spice").check();
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Send booking request" }).click();

  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await expect(page.getByText("Waiting for confirmation")).toBeVisible();
  await expect(page.getByText("Guthuvankaya Curry").first()).toBeVisible();
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expect(staff.getByRole("heading", { name: number })).toBeVisible();
  await expect(staff.getByRole("button", { name: "Cancel booking" })).toBeDisabled();
  await staff.getByLabel("New note").fill("Internal remark");
  await staff.getByRole("button", { name: "Add note" }).click();
  await expect(staff.getByText("Internal remark")).toBeVisible();
  await staff.getByLabel("Message to the customer").fill("See you there");
  await staff.getByRole("button", { name: "Ask for the advance" }).click();
  await expect(staff.getByRole("button", { name: "Ask for the advance" })).toBeHidden();
  await expect(staff.getByRole("button", { name: "Confirm booking" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Waiting for your payment" })).toBeVisible();
  // A quarter of ₹38,100.
  await page.getByRole("button", { name: "Pay ₹9,525" }).click();
  await page.getByRole("button", { name: "Simulate a payment of ₹9,525" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is confirmed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pay the balance" })).toBeVisible();
  await expect(page.getByText("See you there")).toBeVisible();
  await expect(page.getByText("Internal remark")).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancel request" })).toBeHidden();

  await staff.reload();
  await expect(staff.getByRole("button", { name: "Start preparing" })).toBeVisible();
  await expect(staff.getByRole("link", { name: "₹9,525" })).toBeVisible();
  await expectAccessible(staff);
  await staffContext.close();
});

test("a customer signs in, withdraws a request and signs out", async ({ page, isMobile }) => {
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/\/login\?next=/);
  await enterCode(page, newPhone());
  await expect(page.getByText("You have no bookings yet.")).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Book an event" }).click();
  await page.getByLabel("Number of guests").fill("10");
  await page.getByLabel("Meal").selectOption("Dinner");
  await page.getByRole("button", { name: "Next month" }).click();
  const freeDates = page.getByRole("group").getByRole("button", { disabled: false });
  await expect(freeDates.first()).toBeVisible();
  await (isMobile ? freeDates.first() : freeDates.last()).click();
  await page.getByRole("button", { name: "Choose a menu" }).click();
  await page.getByRole("radio", { name: /Festive Veg Spread/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("PIN code").fill("500050");
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Send booking request" }).click();

  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This booking is cancelled" })).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "All my bookings" }).click();
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
  await expect(page.getByRole("paragraph").filter({ hasText: /^Cancelled$/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("the owner sees what is pending and cannot remove a value booking needs", async ({ page, isMobile }) => {
  await page.goto("/admin/settings");
  await staffSignIn(page);
  await expect(page.getByRole("heading", { name: "Online booking is open" })).toBeVisible();
  const email = page.locator("form").filter({ has: page.getByLabel("Email", { exact: true }) });
  await expect(email.getByText("Pending configuration")).toBeVisible();
  await expect(page.getByRole("link", { name: "WhatsApp us" })).toBeHidden();
  await expectAccessible(page);

  await page.getByLabel("Guests per meal").fill("");
  await page.getByRole("button", { name: "Save Guests per meal" }).click();
  await expect(page.getByText("Online booking still needs: Guests per meal")).toBeVisible();

  for (const name of ["Dates", "Menus", "Bookings"]) {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await expectAccessible(page);
  }
  await page.goto("/admin/menus/grand-wedding-spread");
  await expect(page.getByText("Guthuvankaya Curry instead of Veg Curry")).toBeVisible();
  await expectAccessible(page);
});

test("sign-in never sends people to another website", async ({ page }) => {
  await page.goto("/login?next=//evil.example/x");
  await enterCode(page, newPhone());
  await expect(page).toHaveURL(/localhost:3000\/my-bookings$/);
});
