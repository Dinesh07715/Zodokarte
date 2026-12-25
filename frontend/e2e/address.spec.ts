import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { canSignIn, enterCode, newPhone } from "./sign-in";

/**
 * The maps provider is simulated in the browser: these tests need no key and cost nothing.
 * They show that our side works, not that Google's does. See docs/deployment.md for the live check.
 */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

const suggestions = [
  { placeId: "test-1", title: "Test Towers", detail: "Test Road, Hyderabad, Telangana, India", isNamed: true },
  { placeId: "test-2", title: "Test Road", detail: "Warangal, Telangana, India", isNamed: false },
];
const places: Record<string, object> = {
  "test-1": { placeId: "test-1", addressLine: "Test Road, Test Nagar", city: "Hyderabad", state: "Telangana", pincode: "500001" },
  "test-2": { placeId: "test-2", addressLine: "Test Road", city: "Warangal", state: "Telangana", pincode: "506002" },
};
async function simulateProvider(page: Page) {
  const searches: { input: string; session: string }[] = [];
  const sessions: string[] = [];
  await page.route("**/api/v1/places/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/status")) return route.fulfill({ json: { isAvailable: true } });
    const body = route.request().postDataJSON() as { input: string; session: string; placeId: string };
    if (path.endsWith("/choice")) {
      sessions.push(body.session);
      return route.fulfill({ json: places[body.placeId] });
    }
    searches.push(body);
    return route.fulfill({ json: body.input.startsWith("test") ? suggestions : [] });
  });
  return { searches, sessions };
}
const search = (page: Page) => page.getByRole("combobox", { name: "Search for your address" });
const address = (page: Page) => page.getByLabel("Address", { exact: true });

test("a saved address starts from a suggestion, by keyboard or by touch", async ({ page }) => {
  const { searches, sessions } = await simulateProvider(page);
  await page.goto("/profile");
  await enterCode(page, newPhone());
  await page.getByRole("button", { name: "Add an address" }).click();
  await search(page).pressSequentially("te");
  await page.waitForTimeout(500);
  expect(searches).toHaveLength(0);
  await search(page).pressSequentially("st towers", { delay: 40 });
  await expect(page.getByRole("option")).toHaveCount(2);
  expect(searches.map((s) => s.input)).toEqual(["test towers"]);
  await expectAccessible(page);

  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: /Test Towers/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(address(page)).toHaveValue("Test Towers, Test Road, Test Nagar");
  await expect(page.getByLabel("City")).toHaveValue("Hyderabad");
  await expect(page.getByLabel("State (optional)")).toHaveValue("Telangana");
  await expect(page.getByLabel("PIN code")).toHaveValue("500001");
  expect(sessions).toEqual([searches[0]!.session]);

  await page.getByLabel("House or flat number").fill("Flat 402");
  await page.getByLabel("Who receives the food").fill("Receiver");
  await page.getByLabel("Mobile number").fill("9000000001");
  const [saved] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/account/addresses")), page.getByRole("button", { name: "Save address" }).click()]);
  expect(saved.postDataJSON()).toMatchObject({ addressLine: "Flat 402, Test Towers, Test Road, Test Nagar", state: "Telangana", pincode: "500001", placeId: "test-1" });
  await expect(page.getByRole("heading", { name: /^Flat 402/ })).toBeVisible();

  // Another PIN code typed by hand is another place.
  await page.getByRole("button", { name: /^Edit Flat 402/ }).click();
  await page.getByLabel("PIN code").fill("500002");
  const [edited] = await Promise.all([page.waitForRequest((r) => r.method() === "PUT"), page.getByRole("button", { name: "Save address" }).click()]);
  expect(edited.postDataJSON()).toMatchObject({ pincode: "500002" });
  expect(edited.postDataJSON()).not.toHaveProperty("placeId");
});

test("a suggestion at checkout moves the delivery there and changes the price", async ({ page }) => {
  await simulateProvider(page);
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill("500001");
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  await enterCode(page, newPhone());
  const button = page.getByRole("button", { name: /^Place order for/ });
  const before = (await button.textContent())!;
  await search(page).fill("test road");
  await page.getByRole("option", { name: /Warangal/ }).click();
  await expect(address(page)).toHaveValue("Test Road");
  await expect(page.getByRole("strong").filter({ hasText: "506002" })).toBeVisible();
  await expect(button).not.toHaveText(before);
  await page.getByLabel("House or flat number").fill("7");
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Save this address in my account").check();
  await page.getByLabel("I accept the cancellation policy").check();
  await expectAccessible(page);
  await button.click();
  await expect(page.getByText("7, Test Road, Warangal, Telangana 506002")).toBeVisible();
});

test("when suggestions fail, the address can still be typed", async ({ page }) => {
  await simulateProvider(page);
  await page.route("**/api/v1/places/suggestions", (route) => route.fulfill({ status: 503, json: { error: { code: "PLACES_UNAVAILABLE", message: "Address suggestions are not available right now. Please type your address." } } }));
  await page.goto("/profile");
  await enterCode(page, newPhone());
  await page.getByRole("button", { name: "Add an address" }).click();
  await search(page).fill("test road");
  await expect(page.getByText("Please type your address.")).toBeVisible();
  await page.getByLabel("Who receives the food").fill("Receiver");
  await page.getByLabel("Mobile number").fill("9000000001");
  await address(page).fill("5 Test Street");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("PIN code").fill("500001");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByRole("heading", { name: "5 Test Street" })).toBeVisible();
});
