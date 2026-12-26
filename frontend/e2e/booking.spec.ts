import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { chooseTimes } from "./forms";
import { canSignIn, enterCode, newPhone, staffSignIn } from "./sign-in";

/**
 * The whole booking workflow in a real browser. Needs `npm run db:demo`, a staff account
 * and the API's log, where development sign-in codes appear: see the root README.
 */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

async function chooseDate(page: Page, first: boolean): Promise<string> {
  await page.getByRole("button", { name: "Next month" }).click();
  const freeDates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
  await expect(freeDates.first()).toBeVisible();
  const day = first ? freeDates.first() : freeDates.last();
  const name = (await day.locator("span").first().textContent())!;
  await day.click();
  return name;
}
/** Customers who are signed in find their number there already. */
async function fillAddress(page: Page, phone?: string) {
  await page.getByLabel("Name").fill("Browser Test");
  if (phone) await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("PIN code").fill("500050");
}

test("a customer books a customised menu, and staff confirm it", async ({ page, browser, isMobile }) => {
  test.setTimeout(60_000);
  // From the homepage: the catering menus, then one menu, then availability before anything else.
  await page.goto("/");
  await page.getByRole("link", { name: "Explore Catering" }).click();
  await expect(page).toHaveURL(/\/catering$/);
  await expect(page.getByRole("main").getByRole("link", { name: "Check availability" })).toHaveAttribute("href", "/catering/book");
  await page.getByRole("link", { name: /^Book Now.*Grand Wedding Spread/ }).click();
  await page.getByLabel("Number of guests").fill("5");
  await expect(page.getByText("Enter a number from 10 to 200.")).toBeVisible();
  await page.getByRole("button", { name: "Check availability" }).click();
  for (const problem of ["Choose a date.", "Choose when the event starts.", "Choose when the food should arrive.", "Choose when the food is served.", "Enter the address for delivery.", "Enter a 6-digit PIN code.", "Enter your name.", "Enter a 10-digit Indian mobile number."]) await expect(page.getByText(problem)).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Number of guests").fill("120");
  await expect(page.getByLabel("Event type")).toHaveCount(0);
  // Each device books from its own end of next month, so parallel runs do not compete for a place.
  const dayName = await chooseDate(page, isMobile);
  await expect(page.getByText(`Lunch on ${dayName} for 120 guests`)).toBeVisible();
  // Impossible times are explained beside the field, and cannot be sent.
  await expect(page.getByText("We deliver lunch between 11:00 am and 2:00 pm.")).toBeVisible();
  await expect(page.getByLabel("Food should arrive at").getByRole("option")).toHaveCount(8);
  await page.getByLabel("Event starts at").selectOption("1:30 pm");
  await page.getByLabel("Food should arrive at").selectOption("12:00 pm");
  await page.getByLabel("Food is served at").selectOption("1:00 pm");
  await expect(page.getByText("The food cannot be served before the event starts.")).toBeVisible();
  await chooseTimes(page);
  await expect(page.getByText("The food cannot be served before the event starts.")).toBeHidden();
  await page.getByLabel("Setting up at (optional)").selectOption("12:30 pm");
  const phone = newPhone();
  await fillAddress(page, phone);
  await expect(page.getByText("We check that we can deliver to this address before we confirm.")).toBeVisible();
  await page.getByLabel("Less spice").check();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Check availability" }).click();

  await expect(page.getByRole("heading", { name: "Choose a menu" })).toBeFocused();
  await expect(page.getByRole("radio", { name: /Grand Wedding Spread/ })).toBeChecked();
  await expect(page.getByText("₹34,800 for 120 guests")).toBeVisible();
  // Side by side, and another menu chosen from there and back.
  await page.getByText("Compare these menus side by side").click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /^Per plate/ })).toContainText("₹290");
  await expect(table.getByRole("row", { name: /^120 guests/ })).toContainText("₹28,800");
  await expectAccessible(page);
  await table.getByRole("button", { name: "Choose Festive Veg Spread" }).click();
  await expect(page.getByRole("radio", { name: "Festive Veg Spread" })).toBeChecked();
  await table.getByRole("button", { name: "Choose Grand Wedding Spread" }).click();
  await page.getByText("Compare these menus side by side").click();
  await page.getByLabel("Curries: Veg Curry").selectOption({ label: "Guthuvankaya Curry (+₹15 per person)" });
  await page.getByLabel(/Add Sample live counter/).check();
  await expect(page.getByText("₹38,100")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Continue" }).click();

  const summary = page.getByRole("region", { name: "Order summary" });
  for (const text of ["11:00 am", "12:00 pm", "12:30 pm", "1:00 pm", dayName, "1 Test Street, Hyderabad 500050", "Less spice", "Guthuvankaya Curry", "₹38,100", "₹9,525", "₹28,575", "Included in the price"]) await expect(summary.getByText(text, { exact: true }).first()).toBeVisible();
  await expectAccessible(page);
  // Another menu costs less, and the event stays as it was.
  await page.getByRole("button", { name: "Change menu" }).click();
  await page.getByRole("radio", { name: /Festive Veg Spread/ }).check();
  await expect(page.getByText("₹28,800").filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(summary.getByText("₹28,800").first()).toBeVisible();
  await page.getByRole("button", { name: "Change event details" }).click();
  await expect(page.getByLabel("Number of guests")).toHaveValue("120");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("1 Test Street");
  await page.getByRole("button", { name: "Check availability" }).click();
  await page.getByRole("radio", { name: /Grand Wedding Spread/ }).check();
  await page.getByLabel("Curries: Veg Curry").selectOption({ label: "Guthuvankaya Curry (+₹15 per person)" });
  await page.getByLabel(/Add Sample live counter/).check();
  await expect(page.getByText("₹38,100")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // A look elsewhere and a reload lose nothing.
  await page.goto("/catering");
  await page.goto("/catering/book");
  await expect(summary.getByText("₹38,100").first()).toBeVisible();
  await expect(summary.getByText("12:30 pm")).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toHaveValue(phone);
  await enterCode(page, phone);
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByText("Please accept the cancellation policy.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("I accept the cancellation policy").check();
  // Two clicks at once make one booking.
  const sent: string[] = [];
  page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/v1/bookings") && sent.push(r.url()));
  await page.getByRole("button", { name: "Confirm booking" }).dblclick();

  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await expect(page.getByText("Waiting for confirmation")).toBeVisible();
  expect(sent).toHaveLength(1);
  const payment = page.getByRole("region", { name: "Payment details" });
  await expect(payment.getByText("Not paid yet")).toBeVisible();
  await expect(payment.getByText("There is nothing to pay yet.")).toBeVisible();
  for (const time of ["11:00 am", "12:00 pm", "12:30 pm", "1:00 pm"]) await expect(page.getByRole("main").getByText(time, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Guthuvankaya Curry").first()).toBeVisible();
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expect(staff.getByRole("heading", { name: number })).toBeVisible();
  await expect(staff.getByText("12:30 pm")).toBeVisible();
  await expect(staff.getByText("1 Test Street, Hyderabad 500050").first()).toBeVisible();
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
  await expect(payment.getByText("Advance paid")).toBeVisible();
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

test("an event that cannot be booked is refused with the reason, and can be corrected", async ({ page, isMobile }) => {
  await page.goto("/catering/book");
  await page.getByLabel("Number of guests").fill("20");
  await chooseDate(page, isMobile);
  await chooseTimes(page);
  await fillAddress(page, newPhone());
  const button = page.getByRole("button", { name: "Check availability" });
  const refuse = (status: number, code: string, message: string) => page.route("**/api/v1/bookings/check", (route) => route.fulfill({ status, json: { error: { code, message } } }), { times: 1 });
  await refuse(409, "SLOT_FULL", "This date is full.");
  await button.click();
  await expect(page.getByRole("alert").getByText("This date is full.")).toBeVisible();
  await expectAccessible(page);
  await refuse(422, "OUTSIDE_SERVICE_AREA", "We do not cater in 500050 yet.");
  await button.click();
  await expect(page.getByText("We do not cater in 500050 yet.")).toBeVisible();
  await page.getByLabel("PIN code").fill("500001");
  await expect(page.getByText("We do not cater in 500050 yet.")).toBeHidden();
  await button.click();
  await expect(page.getByRole("heading", { name: "Choose a menu" })).toBeVisible();
});

test("while online payment is off, the booking says how to pay and offers no payment", async ({ page, isMobile }) => {
  await page.route("**/api/v1/payments/due?*", (route) =>
    route.fulfill({ json: { isAvailable: false, mode: "TEST", holdMinutes: 30, reviewBookingsFirst: true, purpose: "BOOKING_ADVANCE", amount: "600.00", deadline: null, instructions: "Test instructions" } }),
  );
  await page.goto("/my-bookings");
  await enterCode(page, newPhone());
  await page.getByRole("main").getByRole("link", { name: "Book an event" }).click();
  await page.getByLabel("Number of guests").fill("10");
  await page.getByLabel("Meal").selectOption("Dinner");
  await chooseTimes(page, "Dinner");
  await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await fillAddress(page);
  await page.getByRole("button", { name: "Check availability" }).click();
  await page.getByRole("radio", { name: /Festive Veg Spread/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  const payment = page.getByRole("region", { name: "Payment details" });
  await expect(payment.getByText("Online payment is not available at the moment.")).toBeVisible();
  await expect(payment.getByText("Test instructions")).toBeVisible();
  await expect(payment.getByText("Not paid yet")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(payment.getByText("Nothing to pay")).toBeVisible();
  // Another booking starts from the beginning.
  await page.getByRole("banner").getByRole("link", { name: /^Book/ }).click();
  await expect(page.getByRole("button", { name: "Check availability" })).toBeVisible();
  await expect(page.getByLabel("Number of guests")).toHaveValue("");
});

test("a customer signs in, withdraws a request and signs out", async ({ page, isMobile }) => {
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/\/login\?next=/);
  await enterCode(page, newPhone());
  await expect(page.getByText("You have no bookings yet.")).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Book an event" }).click();
  await page.getByLabel("Number of guests").fill("10");
  await page.getByLabel("Meal").selectOption("Dinner");
  await chooseTimes(page, "Dinner");
  await chooseDate(page, isMobile);
  await fillAddress(page);
  await page.getByRole("button", { name: "Check availability" }).click();
  await page.getByRole("radio", { name: /Festive Veg Spread/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This booking is cancelled" })).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "All my bookings" }).click();
  await expect(page.getByText("Nothing to pay").filter({ visible: true })).toBeVisible();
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
