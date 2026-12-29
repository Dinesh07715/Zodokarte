import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { chooseSlot, continueBooking, fillCheckout } from "./forms";
import { canSignIn, enterCode, newPhone } from "./sign-in";

/** Needs the API started with its stand-in for Google; see "Checks" in the root README. */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");
test.beforeEach(async ({ request }) => {
  const methods = (await (await request.get("/api/v1/auth/methods")).json()) as { google: boolean };
  test.skip(!methods.google, "The API runs without the stand-in for Google");
});

/** Google's own page, in its place: one person, who agrees or does not. The API then checks a really signed token. */
async function standInForGoogle(page: Page, person: { sub: string; email: string; name: string }) {
  // Redirects cannot be intercepted themselves, so the page appears where the API answers with one.
  await page.route("**/api/v1/auth/google/start?*", async (route) => {
    const answer = await route.fetch({ maxRedirects: 0 });
    const google = new URL(answer.headers().location);
    expect(google.origin).toBe("https://accounts.google.com");
    const asked = google.searchParams;
    const back = (result: Record<string, string>) => `${asked.get("redirect_uri")}?${new URLSearchParams({ state: asked.get("state")!, ...result }).toString()}`.replaceAll("&", "&amp;");
    const code = Buffer.from(JSON.stringify({ nonce: asked.get("nonce"), ...person })).toString("base64url");
    await route.fulfill({
      headers: { "content-type": "text/html", "set-cookie": answer.headers()["set-cookie"] },
      body: `<a href="${back({ code })}">Agree</a> <a href="${back({ error: "access_denied" })}">Cancel</a>`,
    });
  });
}
const newPerson = () => {
  const id = newPhone();
  return { sub: `google-${id}`, email: `test-${id}@example.com`, name: "Google Test" };
};

test("a customer signs in with Google in the middle of a booking, and nothing they entered is lost", async ({ page, isMobile }) => {
  test.setTimeout(60_000);
  const person = newPerson();
  await standInForGoogle(page, person);
  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  await page.getByLabel("Meal").selectOption("Dinner");
  await chooseSlot(page, "Dinner");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next month" }).click();
  const dates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
  await expect(dates.first()).toBeVisible();
  await (isMobile ? dates.first() : dates.last()).click();
  await page.getByLabel("Name").fill("Browser Test");
  const phone = newPhone();
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Address", { exact: true }).fill("7 Test Street");
  await page.getByLabel("PIN code", { exact: true }).fill("500050");
  await continueBooking(page);

  const google = page.getByRole("link", { name: "Continue with Google" });
  await expect(google).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with mobile number" })).toBeVisible();
  await expectAccessible(page);
  await google.click();
  await page.getByRole("link", { name: "Agree" }).click();

  await expect(page).toHaveURL(/\/catering\/book$/);
  const summary = page.getByRole("region", { name: "Order summary" });
  for (const text of ["7:00 pm to 8:00 pm", "7 Test Street, Hyderabad 500050", "₹4,800"]) await expect(summary.getByText(text).first()).toBeVisible();
  // Google knows no number, so it is asked for now, and never again.
  await expect(page.getByRole("heading", { name: "Verify your mobile number" })).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toHaveValue(phone);
  await expect(page.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
  await expectAccessible(page);
  await enterCode(page, phone, "Verify number");
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
  const number = new URL(page.url()).pathname.split("/").pop()!;

  await page.goto("/profile");
  await expect(page.getByText(person.email)).toBeVisible();
  await expect(page.getByText("so it cannot be changed here")).toBeVisible();
  await expectAccessible(page);
  await page.goto(`/my-bookings/${number}`);
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  // The next booking starts from the beginning.
  await page.goto("/catering/book");
  await expect(page.getByLabel("Number of guests")).toHaveValue("10");
});

test("a visitor fills in the checkout, signs in with Google, and finds everything there again", async ({ page }) => {
  await standInForGoogle(page, newPerson());
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill("500001");
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  const phone = newPhone();
  await fillCheckout(page, phone);
  await page.getByLabel("Delivery instructions (optional)").fill("Ring twice");
  await page.getByRole("button", { name: "Review your order" }).click();
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  // Back at the review, with everything still in it.
  const delivery = page.getByRole("region", { name: "Delivery" });
  await expect(delivery.getByText("1 Test Street, Hyderabad 500001")).toBeVisible();
  await expect(delivery.getByText("Ring twice")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Cart, 2 packs" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Verify your mobile number" })).toBeVisible();
  await expectAccessible(page);
  await enterCode(page, phone, "Verify number");
  await expect(delivery.getByText("1 Test Street, Hyderabad 500001")).toBeVisible();
  await page.getByRole("button", { name: "Place order for ₹280" }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await expect(page.getByText("Ring twice").filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
});

test("cancelling at Google explains itself, and the page asked for opens afterwards", async ({ page }) => {
  await standInForGoogle(page, newPerson());
  await page.goto("/my-orders");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/login\?/);
  await expect(page.getByText("You did not finish signing in with Google.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with mobile number" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  await expect(page).toHaveURL(/\/my-orders$/);
  await expect(page.getByRole("heading", { name: "My orders", level: 1 })).toBeVisible();
});

test("a customer with a mobile number connects Google, and finds the same account with it", async ({ page, browser }) => {
  const person = newPerson();
  await standInForGoogle(page, person);
  await page.goto("/profile");
  const phone = newPhone();
  await enterCode(page, phone);
  await page.getByRole("link", { name: "Connect Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  await expect(page.getByText(person.email)).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect Google" })).toHaveCount(0);
  await expectAccessible(page);

  const other = await (await browser.newContext()).newPage();
  await standInForGoogle(other, person);
  await other.goto("/login?next=/profile");
  await other.getByRole("link", { name: "Continue with Google" }).click();
  await other.getByRole("link", { name: "Agree" }).click();
  await expect(other.getByText(phone.slice(-5))).toBeVisible();
});

test("the sign-in page offers Google first, then the mobile number, to sign in or to create an account", async ({ page }) => {
  await page.goto("/login");
  const google = page.getByRole("link", { name: "Continue with Google" });
  const mobile = page.getByRole("button", { name: "Continue with mobile number" });
  await expect(mobile).toBeVisible();
  expect((await google.boundingBox())!.y).toBeLessThan((await mobile.boundingBox())!.y);
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("There is no form and no password.")).toBeVisible();
  await expectAccessible(page);

  await mobile.click();
  await expect(page.getByText("We send a 6-digit code to this number by SMS.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Mobile number" })).toBeFocused();
  await page.getByRole("textbox", { name: "Mobile number" }).fill("12345");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Enter a 10-digit Indian mobile number.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(google).toBeVisible();
});

test("while no code can be sent, the sign-in page says so instead of pretending", async ({ page }) => {
  await page.route("**/api/v1/auth/methods", (route) => route.fulfill({ json: { sms: false, whatsapp: false, google: true } }));
  await page.route("**/api/v1/auth/otp/request", (route) => route.fulfill({ status: 503, json: { error: { code: "SIGN_IN_UNAVAILABLE", message: "Sign-in with a code is not available at the moment." } } }));
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with mobile number" }).click();
  await expect(page.getByText("Please continue with Google for now.")).toBeVisible();
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Sign-in with a code is not available at the moment.")).toBeVisible();
  await expect(page.getByLabel("6-digit code")).toHaveCount(0);
  await expectAccessible(page);
});

test("a new code can be asked for after a minute", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/v1/auth/otp/request", (route) => {
    asked++;
    return route.fulfill({ json: { channel: "SMS", expiresInSeconds: 300, resendAfterSeconds: 2 } });
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with mobile number" }).click();
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: /^Resend OTP in \ds$/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Verify" })).toBeDisabled();
  await page.getByRole("button", { name: "Resend OTP", exact: true }).click();
  await expect.poll(() => asked).toBe(2);
});

test("a customer we know by number comes with Google, and continues in their own account", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "Takes a minute, and once is enough");
  test.setTimeout(100_000);
  const phone = newPhone();
  const earlier = await (await browser.newContext()).newPage();
  await earlier.goto("/login?next=/profile");
  await enterCode(earlier, phone);
  await expect(earlier.getByRole("heading", { name: "Your details" })).toBeVisible();
  const saved = await earlier.request.post("/api/v1/account/addresses", { headers: { Origin: new URL(earlier.url()).origin }, data: { name: "Test", phone, addressLine: "9 Known Street", city: "Hyderabad", pincode: "500001" } });
  expect(saved.status()).toBe(201);

  const person = newPerson();
  await standInForGoogle(page, person);
  await page.goto("/login?next=/profile");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  await expect(page.getByText("9 Known Street")).toHaveCount(0);
  await page.waitForTimeout(61_000); // One code a minute for a number.
  await enterCode(page, phone, "Verify number");
  await expect(page.getByRole("status", { name: "Your account" })).toContainText("This number already has an account, so you are signed in to it.");
  await expect(page.getByText("9 Known Street").first()).toBeVisible();
  await expect(page.getByText(person.email)).toBeVisible();
});

test("a number that belongs to another Google account signs in to that account in the middle of an order", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "Takes a minute, and once is enough");
  test.setTimeout(110_000);
  const phone = newPhone();
  const earlier = await (await browser.newContext()).newPage();
  await standInForGoogle(earlier, newPerson());
  await earlier.goto("/login?next=/profile");
  await earlier.getByRole("link", { name: "Continue with Google" }).click();
  await earlier.getByRole("link", { name: "Agree" }).click();
  await enterCode(earlier, phone, "Verify number");
  await expect(earlier.getByText("so it cannot be changed here")).toBeVisible();

  await standInForGoogle(page, newPerson());
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill("500001");
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  await fillCheckout(page, phone);
  await page.getByRole("button", { name: "Review your order" }).click();
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  await page.waitForTimeout(61_000); // One code a minute for a number.
  await enterCode(page, phone, "Verify number");
  const note = page.getByRole("status", { name: "Your account" });
  await expect(note).toContainText("This number already has an account, so you are signed in to it.");
  await expectAccessible(page);
  await note.getByRole("button", { name: "Close this message" }).click();
  await expect(note).toBeEmpty();
  await page.getByRole("button", { name: /^Place order for/ }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await earlier.goto("/my-orders");
  await expect(earlier.getByRole("main").getByRole("listitem").first()).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
});

test("staff sign in with their password only", async ({ page }) => {
  await page.goto("/admin/login");
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByText("Google")).toHaveCount(0);
});

test("a customer who came with Google adds a mobile number to the same account", async ({ page }) => {
  const person = newPerson();
  await standInForGoogle(page, person);
  await page.goto("/login?next=/profile");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Agree" }).click();
  const phone = newPhone();
  await enterCode(page, phone, "Verify number");
  await expect(page.getByText("so it cannot be changed here")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with mobile number" })).toHaveCount(0);
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByText(person.email)).toBeVisible();
  await expect(page.getByText(phone.slice(-5))).toBeVisible();
});

test("codes by WhatsApp say so", async ({ page }) => {
  await page.route("**/api/v1/auth/methods", (route) => route.fulfill({ json: { sms: false, whatsapp: true, google: true } }));
  await page.route("**/api/v1/auth/otp/request", (route) => route.fulfill({ json: { channel: "WHATSAPP", expiresInSeconds: 300, resendAfterSeconds: 60 } }));
  await page.route("**/api/v1/auth/otp/verify", (route) => route.fulfill({ status: 400, json: { error: { code: "CODE_EXPIRED", message: "That code has expired. Please ask for a new one." } } }));
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  await page.getByRole("button", { name: "Continue with mobile number" }).click();
  await expect(page.getByText("We send a 6-digit code to this number on WhatsApp.")).toBeVisible();
  await page.getByLabel("Mobile number").fill("9000000001");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("We sent a code to 9000000001 on WhatsApp.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Resend OTP in \d+s$/ })).toBeDisabled();
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("That code has expired.")).toBeVisible();
  await expectAccessible(page);
});
