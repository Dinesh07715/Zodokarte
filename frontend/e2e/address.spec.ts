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

test.describe("suggestions from Geoapify, in the address field itself", () => {
  test.skip(!process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY, "Build and test with any NEXT_PUBLIC_GEOAPIFY_API_KEY; Geoapify is simulated");

  /** In the shape of Geoapify's documentation; the addresses are made up. */
  const base = { place_id: "g1", lat: 17.4951, lon: 78.3254, country: "India", country_code: "in", state: "Telangana", city: "Hyderabad", result_type: "building" };
  const results = [
    { ...base, name: "Test Towers", street: "Test Road", suburb: "Test Nagar", postcode: "500001" },
    { ...base, place_id: "g2", lat: 17.9689, lon: 79.5941, street: "Test Road", city: "Warangal", postcode: "506002", result_type: "street" },
    { ...base, place_id: "g3", name: "Test Lane", postcode: undefined, result_type: "street" },
    { ...base, place_id: "g4", name: "Telangana", city: undefined, result_type: "state" },
  ];
  async function simulateGeoapify(page: Page, status = 200) {
    const searches: URLSearchParams[] = [];
    await page.route("https://api.geoapify.com/**", (route) => {
      const query = new URL(route.request().url()).searchParams;
      searches.push(query);
      if (status !== 200) return route.fulfill({ status, json: { statusCode: status, error: "Unauthorized", message: "Invalid apiKey" } });
      return route.fulfill({ json: { results: query.get("text")!.startsWith("test") ? results : [], query: {} } });
    });
    return searches;
  }
  const field = (page: Page) => page.getByRole("combobox", { name: "Address", exact: true });

  test("a visitor books with a suggested address, and its point on the map is sent", async ({ page, isMobile }) => {
    const searches = await simulateGeoapify(page);
    await page.goto("/catering/book?menu=festive-veg-spread");
    await page.getByLabel("Number of guests").fill("20");
    await page.getByLabel("Event type").selectOption("Birthday");
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();
    const dates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
    await (isMobile ? dates.first() : dates.last()).click();
    await field(page).pressSequentially("Flat 402, test tow", { delay: 30 });
    const found = page.getByRole("listbox", { name: "Matching addresses" }).getByRole("option");
    await expect(found).toHaveCount(3); // Not the whole state.
    expect(Object.fromEntries(searches.at(-1)!)).toMatchObject({ text: "test tow", filter: "countrycode:in", format: "json" });
    await expect(page.getByText("Powered by Geoapify")).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(found).toHaveCount(0);
    await expect(field(page)).toHaveValue("Flat 402, Test Towers, Test Road, Test Nagar");
    await expect(page.getByLabel("City")).toHaveValue("Hyderabad");
    await expect(page.getByLabel("State (optional)")).toHaveValue("Telangana");
    await expect(page.getByLabel("PIN code")).toHaveValue("500001");

    // Another flat is still the same building.
    const before = searches.length;
    await field(page).fill("Flat 7, Test Towers, Test Road, Test Nagar");
    await page.waitForTimeout(500);
    expect(searches).toHaveLength(before);
    await page.getByLabel("Name").fill("Browser Test");
    await page.getByLabel("Mobile number").fill(newPhone());
    await page.getByRole("button", { name: "Check availability" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await enterCode(page, newPhone());
    await page.getByLabel("I accept the cancellation policy").check();
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/bookings")), page.getByRole("button", { name: "Confirm booking" }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ venue: { addressLine: "Flat 7, Test Towers, Test Road, Test Nagar", pincode: "500001", latitude: 17.4951, longitude: 78.3254 } });
    await expect(page.getByRole("heading", { name: "We have your request" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel request" }).click();
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
  });

  test("at checkout a suggestion moves the delivery, and one without a PIN code does not", async ({ page }) => {
    await simulateGeoapify(page);
    await page.goto("/snacks/sample-dry-mixture");
    await page.getByLabel("Quantity").fill("2");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByText("Added to your cart.")).toBeVisible();
    await page.goto("/cart");
    await page.getByLabel("Delivery PIN code").fill("500001");
    await page.getByRole("button", { name: "Check" }).click();
    await page.getByRole("link", { name: "Continue to checkout" }).click();
    await enterCode(page, newPhone());
    await field(page).fill("test road");
    await page.getByRole("option", { name: /Test Lane/ }).click();
    await expect(page.getByText("We do not know the PIN code of that address.")).toBeVisible();
    await expect(page.getByRole("strong").filter({ hasText: "500001" })).toBeVisible();
    await field(page).fill("7, test road");
    await page.getByRole("option", { name: /Warangal/ }).click();
    await expect(field(page)).toHaveValue("7, Test Road");
    await expect(page.getByRole("strong").filter({ hasText: "506002" })).toBeVisible();
    await page.getByLabel("Name").fill("Browser Test");
    await page.getByLabel("I accept the cancellation policy").check();
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/orders")), page.getByRole("button", { name: /^Place order for/ }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ address: { addressLine: "7, Test Road", pincode: "506002", latitude: 17.9689, longitude: 79.5941 } });
    await expect(page.getByText("7, Test Road, Warangal, Telangana 506002")).toBeVisible();
  });

  test("without a match or with a refused key, the address is typed as before", async ({ page }) => {
    await simulateGeoapify(page);
    await page.goto("/catering/book");
    await field(page).fill("nowhere");
    await expect(page.getByText("No match.")).toBeVisible();
    await page.unroute("https://api.geoapify.com/**");
    await simulateGeoapify(page, 401);
    await field(page).fill("5 other street");
    await expect(page.getByText("Address suggestions are not available right now.")).toBeVisible();
    await expect(field(page)).toHaveValue("5 other street");
    await page.getByLabel("City").focus();
    await expect(page.getByText("House or flat, building, street and area")).toBeVisible();
  });
});
