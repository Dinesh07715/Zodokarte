import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { chooseMeal, chooseSlot, continueBooking, isLoaded } from "./forms";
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
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("PIN code").fill("500050");
}

test("a customer books a menu, and staff confirm it", async ({ page, browser, isMobile }) => {
  test.setTimeout(60_000);
  // From the homepage: the catering menus, then one menu, which is never asked for again.
  await page.goto("/");
  await page.getByRole("link", { name: "Explore Catering" }).click();
  await expect(page).toHaveURL(/\/catering$/);
  await expect(page.getByRole("main").getByRole("heading", { name: "Grand Wedding Spread" })).toBeVisible();
  await expect(page.getByText("Check availability").filter({ visible: true })).toHaveCount(0);
  await page.getByRole("link", { name: /^Book Now.*Grand Wedding Spread/ }).click();
  await expect(page.getByRole("region", { name: "Grand Wedding Spread" }).getByText("₹290")).toBeVisible();
  await expect(page.getByText("Festive Veg Spread").filter({ visible: true })).toHaveCount(0);
  await page.getByLabel("Number of guests").fill("5");
  await expect(page.getByText(/Enter a number from \d+ to 2000\./)).toBeVisible();
  await continueBooking(page);
  for (const problem of ["Choose a date.", "Choose a delivery slot.", "Enter the address for delivery.", "Enter a 6-digit PIN code.", "Enter your name.", "Enter a 10-digit Indian mobile number.", "Enter your email address."]) await expect(page.getByText(problem)).toBeVisible();
  await expectAccessible(page);
  for (const gone of ["Event type", "Event starts at", "Food should arrive at", "Food is served at", /^Setting up/, /^Floor/, "Is there a lift?", /^Parking/]) await expect(page.getByLabel(gone)).toHaveCount(0);
  await page.getByLabel("Number of guests").fill("120");
  // Each device books from its own end of next month, so parallel runs do not compete for a place.
  const dayName = await chooseDate(page, isMobile);
  await expect(page.getByText(`Lunch on ${dayName} for 120 guests`)).toBeVisible();
  await expect(page.getByText("₹34,800 for 120 guests")).toBeVisible();
  await page.getByRole("radio", { name: "11:30 am to 12:00 pm" }).check();
  const phone = newPhone();
  await fillAddress(page, phone);
  await expect(page.getByText("We check that we can deliver to this address before we confirm.")).toBeVisible();
  await page.getByLabel("Less spice").check();
  await expectAccessible(page);
  await continueBooking(page);

  // Set menus are fixed: straight to the summary, until they ask for another menu.
  await expect(page.getByRole("heading", { name: "Review and confirm", level: 2 })).toBeFocused();
  await expect(page.getByRole("link", { name: /customise/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Change menu" }).click();
  await expect(page.getByRole("radio", { name: /Grand Wedding Spread/ })).toBeChecked();
  await expect(page.getByRole("main").getByRole("combobox")).toHaveCount(0);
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
  await expectAccessible(page);
  await page.getByRole("button", { name: "Continue" }).click();

  const summary = page.getByRole("region", { name: "Order summary" });
  for (const text of ["Lunch", "11:30 am to 12:00 pm", dayName, "1 Test Street, Hyderabad 500050", "Less spice", "Veg Curry", "₹34,800", "Included in the price"]) await expect(summary.getByText(text, { exact: true }).first()).toBeVisible();
  await expect(summary.getByText(/Advance|Balance/)).toHaveCount(0);
  // Nobody knows the distance yet, so ₹34,800 is not promised as the final price.
  await expect(page.getByText("We work out the delivery charge first and add it to your booking. You pay only after that.")).toBeVisible();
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
  await expect(page.getByRole("radio", { name: "11:30 am to 12:00 pm" })).toBeChecked();
  await expect(page.getByRole("region", { name: "Festive Veg Spread" })).toBeVisible();
  await continueBooking(page);
  await expect(summary.getByText("₹28,800").first()).toBeVisible();
  await page.getByRole("button", { name: "Change menu" }).click();
  await page.getByRole("radio", { name: /Grand Wedding Spread/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // A look elsewhere and a reload lose nothing.
  await page.goto("/catering");
  await page.goto("/catering/book");
  await expect(summary.getByText("₹34,800").first()).toBeVisible();
  await expect(summary.getByText("11:30 am to 12:00 pm")).toBeVisible();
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
  await expect(page.getByRole("main").getByText("11:30 am to 12:00 pm")).toBeVisible();
  await expect(page.getByText(/Advance/)).toHaveCount(0);
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expect(staff.getByRole("heading", { name: number })).toBeVisible();
  await expect(staff.getByText("Delivery slot: 11:30 am to 12:00 pm")).toBeVisible();
  await expect(staff.getByText("1 Test Street, Hyderabad 500050").first()).toBeVisible();
  await expect(staff.getByRole("button", { name: "Cancel booking" })).toBeDisabled();
  await staff.getByLabel("New note").fill("Internal remark");
  await staff.getByRole("button", { name: "Add note" }).click();
  await expect(staff.getByText("Internal remark")).toBeVisible();

  // On paper the kitchen gets what to cook, and nothing about money.
  await staff.evaluate(() => (window.print = () => {}));
  await staff.getByRole("button", { name: "Print for the kitchen" }).click();
  await staff.emulateMedia({ media: "print" });
  const slip = staff.locator("body > .kitchen-slip");
  for (const text of [number, "120 guests", "LESS SPICE", "Delivery: 11:30 am to 12:00 pm"]) await expect(slip.getByText(text, { exact: true })).toBeVisible();
  await expect(slip.getByRole("listitem").first()).toBeVisible();
  await expect(slip).not.toContainText("₹");
  await expect(staff.getByRole("button", { name: "Print for the kitchen" })).toBeHidden();
  await staff.emulateMedia({ media: null });
  await staff.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(slip).toHaveCount(0);
  await expect(staff.getByRole("button", { name: "Print for the kitchen" })).toBeVisible();

  // The role Staff sees the same booking with nothing to change.
  const viewer = await staffContext.newPage();
  await viewer.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { user: { role: "STAFF", name: null, phone: null, email: "viewer@example.com" } } }));
  await viewer.goto(`/admin/bookings/${number}`);
  await expect(viewer.getByRole("button", { name: "Print for the kitchen" })).toBeVisible();
  await expect(viewer.getByText("Internal remark")).toBeVisible();
  await expect(viewer.getByRole("main").getByRole("button")).toHaveCount(1);
  await expect(viewer.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expectAccessible(viewer);
  await viewer.close();
  await staff.getByLabel("Message to the customer").fill("See you there");
  await staff.getByRole("button", { name: "Ask for payment" }).click();
  await expect(staff.getByRole("button", { name: "Ask for payment" })).toBeHidden();
  await expect(staff.getByRole("button", { name: "Confirm booking" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Waiting for your payment" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pay for your booking" })).toBeVisible();
  // A payment that fails takes nothing, and another can follow.
  await page.getByRole("button", { name: "Pay ₹34,800" }).click();
  await page.getByRole("button", { name: "Simulate a failure" }).click();
  await expect(page.getByText("The payment did not go through.")).toBeVisible();
  await expect(payment.getByText("Not paid yet")).toBeVisible();
  await page.getByRole("button", { name: "Pay ₹34,800" }).click();
  await page.getByRole("button", { name: "Simulate a payment of ₹34,800" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is confirmed" })).toBeVisible();
  await expect(payment.getByText("Paid in full")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  await expect(page.getByText("See you there")).toBeVisible();
  await expect(page.getByText("Internal remark")).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancel request" })).toBeHidden();

  await staff.reload();
  await expect(staff.getByRole("button", { name: "Start preparing" })).toBeVisible();
  await expect(staff.getByRole("link", { name: "₹34,800" })).toBeVisible();
  await expect(staff.getByText(`Catering, full amount, ${number}`)).toBeVisible();
  await expect(staff.getByText("Paid so far: ₹34,800. Left to pay: ₹0.")).toBeVisible();
  await expectAccessible(staff);
  await staffContext.close();
});

test("a menu chosen on the homepage stays chosen, and the slots follow the meal", async ({ page, isMobile }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Book Now.*Festive Veg Spread/ }).click();
  await expect(page.getByRole("region", { name: "Festive Veg Spread" })).toBeVisible();
  await page.getByLabel("Number of guests").fill("20");
  const slots = page.getByRole("group", { name: "Delivery slot" }).getByRole("radio");
  await expect(slots).toHaveCount(3);
  for (const time of ["11:30 am to 12:00 pm", "12:00 pm to 12:30 pm", "12:30 pm to 1:00 pm"]) await expect(page.getByRole("radio", { name: time })).toBeVisible();
  await chooseSlot(page);
  await chooseMeal(page, "Dinner");
  await expect(slots).toHaveCount(2);
  for (const time of ["6:00 pm to 7:00 pm", "7:00 pm to 8:00 pm"]) await expect(page.getByRole("radio", { name: time })).not.toBeChecked();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  const phone = newPhone();
  await fillAddress(page, phone);
  // The lunch slot chosen before does not count for dinner.
  await continueBooking(page);
  await expect(page.getByText("Choose a delivery slot.")).toBeVisible();
  await page.getByRole("radio", { name: "6:00 pm to 7:00 pm" }).check();
  const [checked] = await Promise.all([page.waitForRequest("**/api/v1/bookings/check"), continueBooking(page)]);
  expect(checked.postDataJSON()).toMatchObject({ slot: "DINNER", deliverySlot: "18:00-19:00" });

  // Straight to the review: the menu is not asked for a second time.
  await expect(page.getByRole("heading", { name: "Review and confirm" })).toBeFocused();
  const summary = page.getByRole("region", { name: "Order summary" });
  for (const text of ["Festive Veg Spread", "Dinner", "6:00 pm to 7:00 pm", "₹4,800"]) await expect(summary.getByText(text, { exact: true }).first()).toBeVisible();
  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/bookings")), page.getByRole("button", { name: "Confirm booking" }).click()]);
  expect(sent.postDataJSON()).toMatchObject({ menuSlug: "festive-veg-spread", guestCount: 20, slot: "DINNER", deliverySlot: "18:00-19:00", expectedTotal: "4800.00" });
  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  // The next booking starts without the menu of this one, unless they choose it again.
  await page.goBack();
  await expect(page.getByRole("region", { name: "Festive Veg Spread" })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Catering" }).click();
  await page.getByRole("banner").getByRole("link", { name: /^Book/ }).click();
  await expect(page).toHaveURL(/\/catering\/book$/);
  await expect(page.getByRole("heading", { name: "Event details" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Festive Veg Spread" }).filter({ visible: true })).toHaveCount(0);
});

test("delivery is charged by itself, and follows the address", async ({ page, isMobile }) => {
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page);
  const phone = newPhone();
  await fillAddress(page, phone);
  await page.getByLabel("PIN code").fill("506002");
  await continueBooking(page);
  const summary = page.getByRole("region", { name: "Order summary" });
  await expect(summary.getByText("Delivery, 150 km by road")).toBeVisible();
  // 150 km × ₹8 is above the most that is charged for catering. Snacks have their own figures.
  for (const amount of ["₹4,800", "₹1,000", "₹5,800"]) await expect(summary.getByText(amount, { exact: true })).toBeVisible();
  await expectAccessible(page);

  // Nobody has entered the distance of this one, so no charge is made up.
  await page.getByRole("button", { name: "Change event details" }).click();
  await page.getByLabel("PIN code").fill("500050");
  // However long it takes, the old charge is not shown for the new address.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/v1/bookings/quote", async (route) => { await held; await route.continue(); }, { times: 1 });
  await continueBooking(page);
  await expect(page.getByRole("heading", { name: "Review and confirm" })).toBeVisible();
  await expect(summary).toBeHidden();
  answer();
  await expect(summary.getByText("Not known yet")).toBeVisible();
  await expect(summary.getByText("Total without delivery")).toBeVisible();
  await page.getByRole("button", { name: "Change event details" }).click();
  await page.getByLabel("PIN code").fill("506002");
  await continueBooking(page);

  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/bookings")), page.getByRole("button", { name: "Confirm booking" }).click()]);
  expect(sent.postDataJSON()).toMatchObject({ expectedTotal: "5800.00" });
  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await expect(page.getByText("Delivery, 150 km by road").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Taxes are included in the price.", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
});

test("a delivery charge that nobody knew is set by staff before payment, never forgotten", async ({ page, browser, isMobile }) => {
  test.setTimeout(60_000);
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page);
  const phone = newPhone();
  await fillAddress(page, phone);
  await continueBooking(page);
  await expect(page.getByText("It is not in the total. We contact you about it.")).toBeVisible();
  await expect(page.getByText("We work out the delivery charge first and add it to your booking. You pay only after that.")).toBeVisible();
  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await expect(page.getByText("Not known yet").filter({ visible: true })).toBeVisible();
  const number = page.url().split("/").pop()!.split(/[?#]/)[0];

  const staff = await browser.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  const form = staff.getByRole("form", { name: "Delivery charge not set" });
  await expect(form).toBeVisible();
  await expectAccessible(staff);
  const sent: string[] = [];
  staff.on("request", (r) => r.method() === "POST" && r.url().endsWith("/delivery-charge") && sent.push(r.url()));
  for (const refused of ["0", "0.00", "-5", ""]) {
    await form.getByLabel("Delivery charge, in ₹").fill(refused);
    await form.getByRole("button", { name: "Add to the total" }).click();
  }
  expect(sent).toHaveLength(0);
  await form.getByLabel("Delivery charge, in ₹").fill("350.50");
  await form.getByRole("button", { name: "Add to the total" }).click();
  await expect(form).toBeHidden();
  await expect(staff.getByText("₹5,150.50").first()).toBeVisible();
  await staff.close();

  await page.reload();
  for (const amount of ["₹350.50", "₹5,150.50"]) await expect(page.getByText(amount).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("Not known yet").filter({ visible: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
});

/** What was chosen and nothing else, high on the page and nowhere a second time. */
async function expectInstructions(page: Page, line: string, chosen: string[]) {
  const section = page.getByRole("region", { name: "Important food instructions" });
  await expect(section.getByText(line)).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveText(chosen);
  for (const name of chosen) await expect(page.getByRole("listitem").filter({ hasText: new RegExp(`^${name}$`), visible: true })).toHaveCount(1);
  const { y, x, width, height } = (await section.boundingBox())!;
  // Seen at once, without pushing the rest of the booking away.
  expect(height).toBeLessThan(110);
  const below = (await page.getByRole("heading", { name: "Event", exact: true }).boundingBox())!;
  expect(y).toBeLessThan(page.viewportSize()!.height / 2);
  expect(y).toBeLessThan(below.y);
  expect(x + width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test("food without onions is optional, and reaches the kitchen", async ({ page, browser, isMobile }) => {
  test.setTimeout(60_000);
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page);
  const phone = newPhone();
  await fillAddress(page, phone);

  const without = page.getByLabel("Without onions");
  await expect(without).not.toBeChecked();
  await expect(page.getByText("With onions", { exact: true })).toHaveCount(0);

  // Without a choice the booking goes on, and says nothing about it.
  await continueBooking(page);
  const summary = page.getByRole("region", { name: "Order summary" });
  await expect(summary).toBeVisible();
  await expect(summary.getByText(/onions/)).toHaveCount(0);
  await page.getByRole("button", { name: "Change event details" }).click();
  await expect(without).not.toBeChecked();
  await page.getByLabel("Less spice").check();
  await without.check();
  await expectAccessible(page);
  await page.reload();
  await expect(without).toBeChecked();
  await expect(page.getByLabel("Less spice")).toBeChecked();
  await expect(page.getByLabel("Brahmin food")).not.toBeChecked();
  await continueBooking(page);
  await expect(summary.getByText("Less spice. Without onions")).toBeVisible();

  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  await expectInstructions(page, "Your special food requirements", ["Less spice", "Without onions"]);
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;
  expect(number).toMatch(/^1\d{8}$/);

  const staffContext = await browser.newContext({ viewport: page.viewportSize() });
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expectInstructions(staff, "Kitchen: please follow these instructions", ["Less spice", "Without onions"]);
  await expectAccessible(staff);
  await staffContext.close();
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This booking is cancelled" })).toBeVisible();
});

test("menu changes asked for earlier are approved by staff, and the final price is shown before payment", async ({ page, browser, isMobile }) => {
  test.setTimeout(75_000);
  // Set menus are fixed on the website now. Bookings that asked for changes before must still be decided on.
  const [removed, replaced] = ["Roti", "Veg Curry"];
  const menuRequest = { changes: [{ dish: removed, replacement: null }, { dish: replaced, replacement: "Paneer Butter Masala" }], requirements: "No garlic, please" };
  await page.route("**/api/v1/bookings", (route) => (route.request().method() === "POST" ? route.continue({ postData: JSON.stringify({ ...(route.request().postDataJSON() as object), menuRequest }) }) : route.continue()));
  await page.goto("/catering/festive-veg-spread/customise");
  await expect(page).toHaveURL(/\/catering\/festive-veg-spread$/);
  await page.getByRole("link", { name: "Book this menu" }).click();
  const expectAsked = async (where: Locator) => {
    await expect(where.getByText(`Remove ${removed}`)).toBeVisible();
    await expect(where.getByText(`Paneer Butter Masala instead of ${replaced}`)).toBeVisible();
    await expect(where.getByText(/No garlic, please/)).toBeVisible();
  };
  await page.getByLabel("Number of guests").fill("20");
  await chooseMeal(page, "Dinner");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page, "Dinner");
  const phone = newPhone();
  await fillAddress(page, phone);
  await continueBooking(page);
  const summary = page.getByRole("region", { name: "Order summary" });
  await expect(summary.getByText("₹4,800").first()).toBeVisible();
  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  const mine = page.getByRole("region", { name: "We are checking your menu changes" });
  // No preference was chosen, so there is nothing to point at.
  await expect(page.getByText("Important food instructions")).toHaveCount(0);
  await expectAsked(mine);
  await expect(mine.getByRole("heading", { name: "Original package" })).toBeVisible();
  await expect(mine.getByRole("heading", { name: "Final approved menu" })).toHaveCount(0);
  await expect(page.getByText(/Once we have approved your menu, you see the final price/)).toBeVisible();
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext({ viewport: page.viewportSize() });
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expectAsked(staff.getByRole("region", { name: "Menu changes to approve" }));
  await expect(staff.getByRole("button", { name: "Ask for payment" })).toHaveCount(0);
  await expect(staff.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
  const decision = staff.getByRole("form", { name: "Your decision" });
  await decision.getByRole("button", { name: "Reject changes" }).click();
  await expect(decision.getByText("Tell the customer why the changes are not possible.")).toBeVisible();
  // Staff alter the replacement and charge for it.
  await decision.getByLabel(`Instead of ${replaced}`).fill("Paneer Curry");
  await decision.getByRole("button", { name: "Add a charge" }).click();
  await decision.getByRole("button", { name: "Approve menu" }).click();
  await expect(decision.getByText(/^Give every charge a name/)).toBeVisible();
  await decision.getByLabel("What for").fill("Paneer");
  await decision.getByLabel("Amount in ₹").fill("25");
  await expect(decision.getByText("₹5,300")).toBeVisible();
  await expect(decision.getByRole("alert")).toHaveCount(0);
  await decision.getByLabel("Message to the customer").fill("We cook it fresh for you.");
  await expectAccessible(staff);
  expect(await staff.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(staff.viewportSize()!.width);
  await decision.getByRole("button", { name: "Approve menu" }).click();
  const decided = staff.getByRole("region", { name: "Menu changes: approved" });
  await expect(decided.getByText("₹5,300")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Change this decision" })).toBeVisible();
  await staff.getByRole("button", { name: "Ask for payment" }).click();
  await expect(staff.getByRole("button", { name: "Ask for payment" })).toBeHidden();
  await expect(staff.getByRole("button", { name: "Change this decision" })).toHaveCount(0);
  await staffContext.close();

  await page.reload();
  const final = page.getByRole("region", { name: "Your final menu" });
  await expect(final.getByRole("heading", { name: "Final approved menu" })).toBeVisible();
  await expect(final.getByText(`Paneer Curry instead of ${replaced}`)).toBeVisible();
  await expect(final.getByText("+₹25 per person")).toBeVisible();
  await expect(final.getByText("₹5,300")).toBeVisible();
  await expect(final.getByText("We cook it fresh for you.")).toBeVisible();
  // Before anything about payment.
  const [menuBox, paymentBox] = [(await final.boundingBox())!, (await page.getByRole("region", { name: "Payment details" }).boundingBox())!];
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(paymentBox.y);
  await expectAccessible(page);

  await page.goto(`/my-bookings/${number}`);
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This booking is cancelled" })).toBeVisible();
});

test("a customer makes a menu of their own, and sees its price only once staff have set it", async ({ page, browser, isMobile }) => {
  test.setTimeout(75_000);
  await page.goto("/catering/make-your-own");
  const mine = page.getByRole("region", { name: "Your menu", exact: true });
  await page.getByRole("button", { name: "Continue to booking" }).click();
  await expect(page.getByText("Please choose at least one dish.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Paneer Curry", exact: true }).check();
  await page.getByRole("checkbox", { name: "White Rice", exact: true }).check();
  await page.getByRole("checkbox", { name: "Roti", exact: true }).check();
  await mine.getByRole("button", { name: "Remove Roti" }).click();
  const other = page.getByLabel("A dish that is not on our list");
  await other.fill("Gongura Pappu");
  await other.press("Enter");
  // One of ours, typed by hand, is not a second dish.
  await other.fill("white rice");
  await other.press("Enter");
  await expect(mine.getByRole("listitem")).toHaveText([/White Rice/, /Paneer Curry/, /Gongura Pappu/]);
  // Not added with the button, and still not lost.
  await other.fill("Ragi Sangati");
  await page.getByLabel(/^Special food requirements/).fill("Less oil, please");
  await expectAccessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole("button", { name: "Continue to booking" }).click();

  await page.getByLabel("Number of guests").fill("20");
  await chooseMeal(page, "Dinner");
  await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page, "Dinner");
  const phone = newPhone();
  await fillAddress(page, phone);
  await continueBooking(page);
  const summary = page.getByRole("region", { name: "Order summary" });
  for (const dish of ["White Rice", "Paneer Curry", "Gongura Pappu", "Ragi Sangati"]) await expect(summary.getByRole("listitem").filter({ hasText: dish })).toBeVisible();
  await expect(summary.getByText("Less oil, please")).toBeVisible();
  await expect(summary.getByText("Not set yet")).toHaveCount(2);
  await expect(page.getByText(/We check your dishes and set the price first/)).toBeVisible();
  await enterCode(page, phone);
  await page.getByLabel("I accept the cancellation policy").check();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("region", { name: "We are checking your menu" })).toBeVisible();
  await expect(page.getByText("Once we have set the price of your menu, you see it and pay here.")).toBeVisible();
  await expect(page.getByText(/₹0(?![\d,.])/).filter({ hasNotText: /Paid so far/ }).filter({ visible: true })).toHaveCount(2); // Paid so far, and to pay now.
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext({ viewport: page.viewportSize() });
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/bookings/${number}`);
  await staffSignIn(staff);
  await expect(staff.getByRole("region", { name: "Own menu: set the price" })).toBeVisible();
  const listed = async (view: string, isThere: boolean) => {
    await staff.goto("/admin/bookings");
    await staff.getByRole("button", { name: view }).click();
    await expect(staff.getByRole("button", { name: view })).toHaveAttribute("aria-pressed", "true");
    await staff.getByLabel("Number, name or phone").fill(number);
    await staff.getByRole("button", { name: "Search", exact: true }).last().click();
    await (isThere ? expect(staff.getByRole("main").getByText(number)).toBeVisible() : expect(staff.getByText("No bookings match.")).toBeVisible());
  };
  for (const view of ["All orders", "Pending orders", "Pending approval", "Customized menus"]) await listed(view, true);
  await expectAccessible(staff);
  await staff.goto(`/admin/bookings/${number}`);
  await expect(staff.getByRole("region", { name: "Own menu: set the price" })).toBeVisible();
  await expect(staff.getByRole("button", { name: "Ask for payment" })).toHaveCount(0);
  const decision = staff.getByRole("form", { name: "Your decision" });
  await expect(decision.getByRole("button", { name: "Reject changes" })).toHaveCount(0);
  await decision.getByRole("button", { name: "Approve menu" }).click();
  await expect(decision.getByRole("alert")).toBeVisible();
  await decision.getByLabel("Amount in ₹").fill("210");
  await expectAccessible(staff);
  await decision.getByRole("button", { name: "Approve menu" }).click();
  await expect(staff.getByRole("region", { name: "Own menu: approved" })).toBeVisible();
  await listed("Pending approval", false);
  await listed("Customized menus", true);
  await staff.goto(`/admin/bookings/${number}`);
  await staff.getByRole("button", { name: "Ask for payment" }).click();
  await expect(staff.getByRole("button", { name: "Ask for payment" })).toBeHidden();
  await staffContext.close();

  await page.reload();
  await expect(page.getByRole("region", { name: "Your final menu" }).getByText("₹4,200")).toBeVisible();
  await expect(page.getByText("Not set yet")).toHaveCount(0);
  await expectAccessible(page);
  // The next menu starts empty.
  await page.goto("/catering/make-your-own");
  await expect(mine.getByText("No dishes yet.")).toBeVisible();
  await page.goto(`/my-bookings/${number}`);
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This booking is cancelled" })).toBeVisible();
});

test("an API that does not charge delivery or take an onion preference yet is asked as before", async ({ page, isMobile }) => {
  await page.route("**/api/v1/bookings/window", async (route) => {
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: { ...((await answer.json()) as object), chargesDelivery: undefined, takesOnionPreference: undefined, takesMenuRequests: undefined } });
  });
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await chooseSlot(page);
  await fillAddress(page, newPhone());
  await expect(page.getByLabel("Brahmin food")).toBeVisible();
  await expect(page.getByText("Without onions")).toHaveCount(0);
  const [asked] = await Promise.all([page.waitForRequest("**/api/v1/bookings/quote"), continueBooking(page)]);
  expect(asked.postDataJSON()).not.toHaveProperty("pincode");
  await expect(page.getByRole("region", { name: "Order summary" }).getByText("₹4,800").first()).toBeVisible();
});

test("another menu can be chosen on purpose, and a reload keeps it", async ({ page, isMobile }) => {
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, !isMobile);
  await chooseSlot(page);
  await fillAddress(page, newPhone());
  await page.getByRole("link", { name: "Change menu" }).click();
  await page.getByRole("main").getByRole("link", { name: /^Book Now.*Bagara Special/ }).click();
  await expect(page.getByRole("region", { name: "Bagara Special" })).toBeVisible();
  await expect(page.getByLabel("Number of guests")).toHaveValue("20");
  await continueBooking(page);
  const summary = page.getByRole("region", { name: "Order summary" });
  await expect(summary.getByRole("heading", { name: "Bagara Special" })).toBeVisible();
  await page.getByRole("button", { name: "Change menu" }).click();
  await page.getByRole("radio", { name: /Festive Veg Spread/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(summary.getByRole("heading", { name: "Festive Veg Spread" })).toBeVisible();
  await page.reload();
  await expect(summary.getByRole("heading", { name: "Festive Veg Spread" })).toBeVisible();
});

test("what was filled in is still there after a refresh and in a new tab, and can be cleared", async ({ page, context }) => {
  await page.goto("/catering/book?menu=bagara-special");
  await page.getByLabel("Number of guests").fill("40");
  const day = await chooseDate(page, true);
  await chooseSlot(page);
  await fillAddress(page, newPhone());
  const isKept = async (tab: Page) => {
    await expect(tab.getByText("We kept the details you had filled in.")).toBeVisible();
    await expect(tab.getByLabel("Number of guests")).toHaveValue("40");
    await expect(tab.getByRole("button", { name: day })).toHaveAttribute("aria-pressed", "true");
    await expect(tab.getByLabel("Name")).toHaveValue("Browser Test");
    await expect(tab.getByLabel("PIN code")).toHaveValue("500050");
  };
  await page.reload();
  await isKept(page);
  await page.close();
  const later = await context.newPage();
  await later.goto("/catering/book?menu=bagara-special");
  await isKept(later);
  await expectAccessible(later);
  // Also once the event has been checked.
  await continueBooking(later);
  const summary = (tab: Page) => tab.getByRole("region", { name: "Order summary" });
  await expect(summary(later)).toContainText("Browser Test");
  await later.close();
  const last = await context.newPage();
  await last.goto("/catering/book?menu=bagara-special");
  await expect(summary(last)).toContainText("Browser Test");
  await last.getByRole("button", { name: "Clear and start again" }).click();
  await expect(last.getByLabel("Name")).toHaveValue("");
  await last.reload();
  await expect(last.getByLabel("Name")).toHaveValue("");
  await expect(last.getByRole("button", { name: "Clear and start again" })).toHaveCount(0);
});

test("an event that cannot be booked is refused with the reason, and can be corrected", async ({ page, isMobile }) => {
  await page.goto("/catering/book");
  await page.getByLabel("Number of guests").fill("20");
  await chooseDate(page, isMobile);
  await chooseSlot(page);
  await fillAddress(page, newPhone());
  const button = page.getByRole("button", { name: "Continue", exact: true });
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
    route.fulfill({ json: { isAvailable: false, mode: "TEST", holdMinutes: 30, reviewBookingsFirst: true, purpose: "BOOKING_FULL", amount: "2400.00", deadline: null, instructions: "Test instructions" } }),
  );
  await page.goto("/my-bookings");
  await enterCode(page, newPhone());
  await page.getByRole("main").getByRole("link", { name: "Book an event" }).click();
  await page.getByLabel("Number of guests").fill("10");
  await chooseMeal(page, "Dinner");
  await chooseSlot(page, "Dinner");
  await page.getByRole("button", { name: "Next month" }).click();
  await chooseDate(page, isMobile);
  await fillAddress(page);
  await continueBooking(page);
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
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  await expect(page.getByLabel("Number of guests")).toHaveValue("10");
});

test("a customer signs in, withdraws a request and signs out", async ({ page, isMobile }) => {
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/\/login\?next=/);
  await enterCode(page, newPhone());
  await expect(page.getByText("You have no bookings yet.")).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Book an event" }).click();
  await page.getByLabel("Number of guests").fill("10");
  await chooseMeal(page, "Dinner");
  await chooseSlot(page, "Dinner");
  await chooseDate(page, isMobile);
  await fillAddress(page);
  await continueBooking(page);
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

  // Catering shows all that belongs to catering, and Snacks all that belongs to snacks.
  for (const [part, pages] of [["Catering", ["Bookings", "Dates", "Menus", "Events", "Products", "Daily menu"]], ["Snacks", ["Snack orders", "Products", "Add product", "Categories"]]] as const) {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: part }).click();
    const tabs = page.getByRole("navigation", { name: `${part} pages` });
    await expect(tabs.getByRole("link")).toHaveText(pages.map((name) => new RegExp(`^${name}`)));
    await expect(page.getByRole("heading", { name: pages[0], level: 1 })).toBeVisible();
    await isLoaded(page);
    await expectAccessible(page);
    await tabs.getByRole("link", { name: part === "Catering" ? "Menus" : "Products" }).click();
    await expect(page.getByRole("heading", { name: part === "Catering" ? "Menus" : "Products", level: 1 })).toBeVisible();
    await isLoaded(page);
    await expectAccessible(page);
  }
  await page.goto("/admin/bookings");
  await page.getByRole("navigation", { name: "Catering pages" }).getByRole("link", { name: "Dates" }).click();
  await expect(page.getByRole("heading", { name: "Dates", level: 1 })).toBeVisible();
  await isLoaded(page);
  await page.goto("/admin/menus/grand-wedding-spread");
  await expect(page.getByRole("heading", { name: /^Dishes, \d+ chosen/ })).toBeVisible();
  await expect(page.getByText(/swap|extras/i)).toHaveCount(0);
  await expectAccessible(page);
});

test("sign-in never sends people to another website", async ({ page }) => {
  await page.goto("/login?next=//evil.example/x");
  await enterCode(page, newPhone());
  await expect(page).toHaveURL(/localhost:3000\/my-bookings$/);
});
