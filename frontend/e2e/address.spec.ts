import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { chooseTimes, fillCheckout, signInToOrder } from "./forms";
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
  await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("500001");
  expect(sessions).toEqual([searches[0]!.session]);

  await page.getByLabel("House or flat number").fill("Flat 402");
  await page.getByLabel("Who receives the food").fill("Receiver");
  await page.getByLabel("Mobile number").fill("9000000001");
  const [saved] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/account/addresses")), page.getByRole("button", { name: "Save address" }).click()]);
  expect(saved.postDataJSON()).toMatchObject({ addressLine: "Flat 402, Test Towers, Test Road, Test Nagar", state: "Telangana", pincode: "500001", placeId: "test-1" });
  await expect(page.getByRole("heading", { name: /^Flat 402/ })).toBeVisible();

  // Another PIN code typed by hand is another place.
  await page.getByRole("button", { name: /^Edit Flat 402/ }).click();
  await page.getByLabel("PIN code", { exact: true }).fill("500002");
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
  // The search through our API is for customers who are signed in.
  await page.goto("/login?next=/checkout");
  await enterCode(page, newPhone());
  const button = page.getByRole("button", { name: /^Place order for/ });
  const before = (await button.textContent())!;
  await search(page).fill("test road");
  await page.getByRole("option", { name: /Warangal/ }).click();
  await expect(address(page)).toHaveValue("Test Road");
  await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("506002");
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
  await page.getByLabel("PIN code", { exact: true }).fill("500001");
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
  const area = { ...base, place_id: "g5", lat: 26.9124, lon: 75.7873, city: "Jaipur", state: "Rajasthan", postcode: "302001", result_type: "postcode" };
  /** One grey pixel for every piece of the map. */
  const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM8c+bMfwAGgAL+3b7dAAAAAABJRU5ErkJggg==", "base64");
  async function simulateGeoapify(page: Page, status = 200) {
    const searches: URLSearchParams[] = [];
    const pins: URLSearchParams[] = [];
    await page.route("https://maps.geoapify.com/**", (route) => route.fulfill({ contentType: "image/png", body: TILE }));
    await page.route("https://api.geoapify.com/**", (route) => {
      const { searchParams: query, pathname } = new URL(route.request().url());
      const isPin = pathname.endsWith("/reverse");
      (isPin ? pins : searches).push(query);
      if (status !== 200) return route.fulfill({ status, json: { statusCode: status, error: "Unauthorized", message: "Invalid apiKey" } });
      if (isPin) return route.fulfill({ json: { results: [{ ...base, name: undefined, housenumber: "9", street: "Pin Street", suburb: "Pin Nagar", postcode: "500001" }] } });
      const text = query.get("text")!;
      return route.fulfill({ json: { results: text.startsWith("test") ? results : text === "302001" ? [area] : [], query: {} } });
    });
    return { searches, pins };
  }
  const map = (page: Page) => page.getByRole("application", { name: /^Map/ });
  const field = (page: Page) => page.getByRole("combobox", { name: "Address", exact: true });

  test("a visitor books with a suggested address, and its point on the map is sent", async ({ page, isMobile }) => {
    const { searches } = await simulateGeoapify(page);
    await page.goto("/catering/book?menu=festive-veg-spread");
    await page.getByLabel("Number of guests").fill("20");
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();
    const dates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
    await (isMobile ? dates.first() : dates.last()).click();
    await chooseTimes(page);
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
    await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("500001");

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
    await field(page).fill("test road");
    await page.getByRole("option", { name: /Test Lane/ }).click();
    await expect(page.getByText("We do not know the PIN code of that address.")).toBeVisible();
    await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("");
    await field(page).fill("7, test road");
    await page.getByRole("option", { name: /Warangal/ }).click();
    await expect(field(page)).toHaveValue("7, Test Road");
    await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("506002");
    const phone = newPhone();
    await page.getByLabel("Name").fill("Browser Test");
    await page.getByLabel("Mobile number").fill(phone);
    await page.getByLabel("I accept the cancellation policy").check();
    await signInToOrder(page, phone);
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/orders")), page.getByRole("button", { name: /^Place order for/ }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ address: { addressLine: "7, Test Road", pincode: "506002", latitude: 17.9689, longitude: 79.5941 } });
    await expect(page.getByText("7, Test Road, Warangal, Telangana 506002")).toBeVisible();
  });

  test("the pin is moved on the map, and its place is what we are sent", async ({ page }) => {
    const { pins } = await simulateGeoapify(page);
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
    await address(page).fill("");
    await page.getByRole("button", { name: "Choose on the map" }).click();
    await expect(map(page).locator("img.leaflet-tile-loaded").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
    await expectAccessible(page);
    await map(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    expect(pins).toHaveLength(1);
    const first = pins[0]!;
    expect(Number(first.get("lon"))).toBeGreaterThan(78.4867);

    // The customer's own words stay when the pin moves again.
    await address(page).fill("Flat 3, Blue Gate House");
    const box = (await map(page).boundingBox())!;
    await page.mouse.move(box.x + 150, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 60, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByText("The map says: 9, Pin Street, Pin Nagar.")).toBeVisible();
    await expect(address(page)).toHaveValue("Flat 3, Blue Gate House");
    const last = pins.at(-1)!;
    expect(last.get("lat")).not.toBe(first.get("lat"));

    await signInToOrder(page, phone);
    await expect(map(page)).toBeVisible();
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/orders")), page.getByRole("button", { name: /^Place order for/ }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ address: { addressLine: "Flat 3, Blue Gate House", pincode: "500001", latitude: Number(last.get("lat")), longitude: Number(last.get("lon")) } });
    await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel order" }).click();
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
  });

  test("a hostel is looked up by its whole name, also when streets come first", async ({ page }) => {
    const { searches } = await simulateGeoapify(page);
    const hostel = { ...base, place_id: "g6", name: "3 Star Boys Hostel", street: "Test Road", postcode: "500001", result_type: "amenity" };
    await page.route("https://api.geoapify.com/v1/geocode/**", (route) => {
      const query = new URL(route.request().url()).searchParams;
      searches.push(query);
      return route.fulfill({ json: { results: query.get("type") === "amenity" ? [hostel] : results } });
    });
    await page.goto("/catering/book");
    await field(page).fill("3 Star Boys Hostel, Hyderabad");
    await expect(page.getByRole("option", { name: /3 Star Boys Hostel/ })).toBeVisible();
    await expect(page.getByRole("listbox", { name: "Matching addresses" }).getByRole("option").first()).toContainText("3 Star Boys Hostel");
    expect(searches[0]!.get("text")).toBe("3 star boys hostel, hyderabad");
  });

  test("a PIN code anywhere in India is found, and whether we deliver there is said apart from that", async ({ page }) => {
    await simulateGeoapify(page);
    await page.goto("/catering/book");
    await field(page).fill("302001");
    await page.getByRole("option", { name: /302001/ }).click();
    await expect(page.getByLabel("City")).toHaveValue("Jaipur");
    await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("302001");
    await expect(address(page)).toHaveValue("");
    await expect(page.getByText("That is the area only.")).toBeVisible();
    await expect(map(page)).toBeVisible();
    await expect(page.getByText("We check that we can deliver to this address before we confirm.")).toBeVisible();
    // The answer is the API's own, whatever it is.
    await page.route("**/api/v1/bookings/reach", (route) => route.fulfill({ json: { status: "OUTSIDE", message: "We do not cater that far." } }));
    await page.getByLabel("PIN code", { exact: true }).fill("302002");
    await expect(page.getByText("We do not cater that far.")).toBeVisible();
  });

  test("the customer's own position sets the pin, and a refusal is explained", async ({ page, context }) => {
    const { pins } = await simulateGeoapify(page);
    await page.goto("/catering/book");
    await page.getByRole("button", { name: "Use my current location" }).click();
    await expect(page.getByText("Your device did not tell us where you are.")).toBeVisible();
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 17.41, longitude: 78.45 });
    await page.getByRole("button", { name: "Use my current location" }).click();
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    expect(Object.fromEntries(pins.at(-1)!)).toMatchObject({ lat: "17.41", lon: "78.45" });
    // Nothing is sent while the pin's address is still to come.
    await map(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Check availability" })).toBeEnabled();
    // A reload before the check keeps what was typed, and the map.
    await page.getByLabel("Number of guests").fill("35");
    await page.getByLabel("Name").fill("Browser Test");
    await page.reload();
    await expect(page.getByLabel("Number of guests")).toHaveValue("35");
    await expect(page.getByLabel("Name")).toHaveValue("Browser Test");
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    await expect(map(page)).toBeVisible();
  });

  test("a map or limit that fails leaves the typed address", async ({ page }) => {
    await simulateGeoapify(page, 429);
    await page.route("https://maps.geoapify.com/**", (route) => route.fulfill({ status: 429 }));
    await page.goto("/catering/book");
    await field(page).fill("test road");
    await expect(page.getByText("Address search is very busy.")).toBeVisible();
    await page.getByRole("button", { name: "Choose on the map" }).click();
    await expect(page.getByText("The map cannot be shown right now.")).toBeVisible();
    await map(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("we could not look up its address")).toBeVisible();
    await expect(field(page)).toHaveValue("test road");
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
