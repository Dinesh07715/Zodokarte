import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { chooseSlot, continueBooking, fillCheckout, signInToOrder } from "./forms";
import { dragPin, googlePin, simulateGoogleMap } from "./google-maps-stub";
import { canSignIn, enterCode, newPhone } from "./sign-in";

/**
 * Google and Geoapify are simulated in the browser: these tests need no key and cost nothing.
 * They show that our side works, not that theirs does. See docs/deployment.md for the live check.
 */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");
const address = (page: Page) => page.getByLabel("Address", { exact: true });
const field = (page: Page) => page.getByRole("combobox", { name: "Address", exact: true });
const pincode = (page: Page) => page.getByLabel("PIN code", { exact: true });

async function goToCheckout(page: Page) {
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill("500001");
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
}

test.describe("Google Maps", () => {
  const suggestions = [
    { placeId: "test-1", title: "Test Towers", detail: "Test Road, Hyderabad, Telangana, India", isNamed: true },
    { placeId: "test-2", title: "Test Road", detail: "Warangal, Telangana, India", isNamed: false },
    { placeId: "test-3", title: "Test Nagar", detail: "Hyderabad, Telangana, India", isNamed: false },
  ];
  const places: Record<string, object> = {
    "test-1": { placeId: "test-1", addressLine: "Test Road, Test Nagar", city: "Hyderabad", state: "Telangana", pincode: "500001", latitude: 17.39, longitude: 78.48, zoom: 17 },
    "test-2": { placeId: "test-2", addressLine: "Test Road", city: "Warangal", state: "Telangana", pincode: "506002", latitude: 17.9689, longitude: 79.5941, zoom: 16 },
    "test-3": { placeId: "test-3", addressLine: "Test Nagar", city: "Hyderabad", state: "Telangana", pincode: "500001", latitude: 17.4, longitude: 78.4, zoom: 14 },
  };
  type At = { latitude: number; longitude: number };
  async function simulateGoogle(page: Page) {
    const searches: { input: string; session: string }[] = [];
    const sessions: string[] = [];
    const pins: At[] = [];
    const scripts = await simulateGoogleMap(page);
    await page.route("**/api/v1/places/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/status")) return route.fulfill({ json: { isAvailable: true } });
      const body = route.request().postDataJSON() as { input: string; session: string; placeId: string } & At;
      if (path.endsWith("/choice")) {
        sessions.push(body.session);
        return route.fulfill({ json: places[body.placeId] });
      }
      if (path.endsWith("/at")) {
        pins.push({ latitude: body.latitude, longitude: body.longitude });
        // Everything north of the city is Warangal here.
        const isFar = body.latitude > 17.45;
        return route.fulfill({ json: { nearest: { place: { placeId: "near", addressLine: "9, Pin Street, Pin Nagar", city: isFar ? "Warangal" : "Hyderabad", state: "Telangana", pincode: isFar ? "506002" : "500001", latitude: body.latitude, longitude: body.longitude, zoom: 17 }, distance: 8 } } });
      }
      searches.push(body);
      return route.fulfill({ json: body.input.startsWith("test") ? suggestions : [] });
    });
    return { searches, sessions, pins, scripts };
  }
  const bill = (page: Page) => page.getByRole("region", { name: "Your order" }).getByRole("definition").last();
  const sentTo = (page: Page, method: string, path: string) => page.waitForRequest((r) => r.method() === method && r.url().endsWith(path));

  test("a saved address starts from a suggestion in the address field, by keyboard", async ({ page }) => {
    const { searches, sessions, scripts } = await simulateGoogle(page);
    await page.goto("/profile");
    await enterCode(page, newPhone());
    await page.getByRole("button", { name: "Add an address" }).click();
    await field(page).pressSequentially("te");
    await page.waitForTimeout(500);
    expect(searches).toHaveLength(0);
    await field(page).pressSequentially("st towers", { delay: 40 });
    await expect(page.getByRole("option")).toHaveCount(3);
    expect(searches.map((s) => s.input)).toEqual(["test towers"]);
    await expect(page.getByText("Google Maps", { exact: true })).toBeVisible();
    await expect(page.getByText("Geoapify")).toHaveCount(0);
    await expectAccessible(page);

    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("option", { name: /Test Towers/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("option")).toHaveCount(0);
    await expect(address(page)).toHaveValue("Test Towers, Test Road, Test Nagar");
    await expect(page.getByLabel("City")).toHaveValue("Hyderabad");
    await expect(page.getByLabel("State (optional)")).toHaveValue("Telangana");
    await expect(pincode(page)).toHaveValue("500001");
    expect(sessions).toEqual([searches[0]!.session]);

    await expect(googlePin(page)).toBeVisible();
    expect(Object.fromEntries(scripts[0]!)).toMatchObject({ key: "test", loading: "async" });
    expect(await page.evaluate("mapOptions")).toMatchObject({ gestureHandling: "cooperative", mapId: "test", center: { lat: 17.39, lng: 78.48 } });
    await expectAccessible(page);

    await address(page).fill("Flat 402, Test Towers, Test Road, Test Nagar");
    await page.getByLabel("Who receives the food").fill("Receiver");
    await page.getByLabel("Mobile number").fill("9000000001");
    const [saved] = await Promise.all([sentTo(page, "POST", "/account/addresses"), page.getByRole("button", { name: "Save address" }).click()]);
    expect(saved.postDataJSON()).toMatchObject({ addressLine: "Flat 402, Test Towers, Test Road, Test Nagar", pincode: "500001", placeId: "test-1", latitude: 17.39, longitude: 78.48 });

    // Another PIN code typed by hand is another place.
    await page.getByRole("button", { name: /^Edit Flat 402/ }).click();
    await expect(googlePin(page)).toBeVisible();
    await pincode(page).fill("500002");
    const [edited] = await Promise.all([page.waitForRequest((r) => r.method() === "PUT"), page.getByRole("button", { name: "Save address" }).click()]);
    expect(edited.postDataJSON()).toMatchObject({ pincode: "500002" });
    expect(edited.postDataJSON()).not.toHaveProperty("placeId");
    expect(edited.postDataJSON()).not.toHaveProperty("latitude");
  });

  test("at checkout the pin decides the price, and stays through the cart, a reload and the review", async ({ page }) => {
    const { pins } = await simulateGoogle(page);
    const priced: (Partial<At> & { pincode: string })[] = [];
    page.on("request", (r) => r.url().endsWith("/cart/pincode") && priced.push(r.postDataJSON() as (typeof priced)[number]));
    await goToCheckout(page);
    await expect(bill(page)).toHaveText("₹280");
    const phone = newPhone();
    await page.getByLabel("Name").fill("Browser Test");
    await page.getByLabel("Mobile number").fill(phone);
    await page.getByLabel("Email").fill("test@example.com");
    await field(page).fill("7, test road");
    await page.getByRole("option", { name: /Test Towers/ }).click();
    await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");
    await expect.poll(() => priced.at(-1)).toEqual({ pincode: "500001", latitude: 17.39, longitude: 78.48 });
    const before = priced.length;

    // Within the city: another point, and the customer's own words stay.
    await dragPin(page, 30, 20);
    await expect.poll(() => pins).toEqual([{ latitude: 17.388, longitude: 78.483 }]);
    await expect(page.getByText("Detected address: 9, Pin Street, Pin Nagar")).toBeVisible();
    await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");
    await expect.poll(() => priced.slice(before)).toEqual([{ pincode: "500001", latitude: 17.388, longitude: 78.483 }]);
    await expect(page.getByText("Pin: 17.388000, 78.483000")).toBeVisible();
    await expect(page.getByRole("button", { name: "Review your order" })).toBeEnabled();

    // To the cart and back, and a reload.
    await page.goto("/cart");
    await page.getByRole("link", { name: "Continue to checkout" }).click();
    await expect(page.getByText("Pin: 17.388000, 78.483000")).toBeVisible();
    await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");
    await page.reload();
    await expect(page.getByText("Pin: 17.388000, 78.483000")).toBeVisible();
    await expect(googlePin(page)).toBeVisible();

    // Far away: another PIN code and another price.
    await googlePin(page).scrollIntoViewIfNeeded();
    for (let i = 0; i < 8; i++) await dragPin(page, 0, -90);
    await expect(pincode(page)).toHaveValue("506002");
    await expect(page.getByLabel("City")).toHaveValue("Warangal");
    await expect(bill(page)).not.toHaveText("₹280");
    await expect.poll(() => priced.at(-1)).toEqual({ pincode: "506002", ...pins.at(-1) });
    await page.getByRole("button", { name: "Confirm this location" }).click();
    await page.getByLabel("I accept the cancellation policy").check();
    await expectAccessible(page);
    await signInToOrder(page, phone);
    await page.getByRole("button", { name: "Change delivery details" }).click();
    await expect(page.getByText(`Pin: ${pins.at(-1)!.latitude.toFixed(6)}`)).toBeVisible();
    await page.getByRole("button", { name: "Review your order" }).click();
    const [sent] = await Promise.all([sentTo(page, "POST", "/api/v1/orders"), page.getByRole("button", { name: /^Place order for/ }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ address: { pincode: "506002", ...pins.at(-1) } });
    expect(sent.postData()).not.toMatch(/distance|charge/i); // Our API works them out itself.
    await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel order" }).click();
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
  });

  for (const [where, moves, city, pin] of [["within the PIN code", 1, "Hyderabad", "500001"], ["to another PIN code", 8, "Warangal", "506002"]] as const) {
    test(`a price that fails after the pin moved ${where} loses nothing, and one press goes on`, async ({ page }) => {
      await simulateGoogle(page);
      await goToCheckout(page);
      await page.getByLabel("Name").fill("Browser Test");
      await page.getByLabel("Mobile number").fill(newPhone());
      await page.getByLabel("Email").fill("test@example.com");
      await field(page).fill("7, test road");
      await page.getByRole("option", { name: /Test Towers/ }).click();
      await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");
      await page.getByLabel("Landmark").fill("Blue gate");
      await page.getByLabel("I accept the cancellation policy").check();
      await expect(page.getByRole("button", { name: "Review your order" })).toBeEnabled();

      await page.route("**/api/v1/cart/pincode", (route) => route.fulfill({ status: 503, json: { error: { code: "INTERNAL_ERROR", message: "Please try again soon." } } }));
      for (let i = 0; i < moves; i++) await dragPin(page, 0, -90);
      await expect(page.getByText("Please try again soon.")).toBeVisible();
      await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");
      await expect(page.getByLabel("City")).toHaveValue("Hyderabad");
      await expect(page.getByLabel("Landmark")).toHaveValue("Blue gate");
      // Still failing: nothing is lost, and the review does not open with an old price.
      await page.getByRole("button", { name: "Review your order" }).click();
      await expect(page.getByRole("button", { name: "Review your order" })).toBeEnabled();
      await expect(address(page)).toHaveValue("7, Test Towers, Test Road, Test Nagar");

      await page.unroute("**/api/v1/cart/pincode");
      await address(page).fill("Flat 8, Test Towers");
      await page.getByRole("button", { name: "Review your order" }).click();
      await expect(page.getByRole("heading", { name: "Review and place order" })).toBeVisible();
      await expect(page.getByText(new RegExp(`Flat 8, Test Towers.*${city}, Telangana ${pin}`))).toBeVisible();
    });
  }

  test("a booking checks the road to the pin, moved by keyboard or a tap on the map", async ({ page }) => {
    const { pins } = await simulateGoogle(page);
    await page.route("**/api/v1/bookings/reach", (route) => {
      const { latitude } = route.request().postDataJSON() as Partial<At>;
      return route.fulfill({ json: latitude === undefined ? { status: "UNKNOWN", message: "By PIN code only." } : { status: latitude > 17.395 ? "OUTSIDE" : "REACHABLE", message: `Asked for ${latitude}.` } });
    });
    await page.goto("/catering/book");
    // An area is no address: its middle is not sent.
    await field(page).fill("test nagar");
    await page.getByRole("option", { name: /Test Nagar/ }).click();
    await expect(page.getByText("That is the area only.")).toBeVisible();
    await expect(page.getByText("By PIN code only.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm this location" })).toBeHidden();

    await field(page).fill("test towers");
    await page.getByRole("option", { name: /Test Towers/ }).click();
    await expect(page.getByText("Asked for 17.39.")).toBeVisible();
    await googlePin(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => pins.at(-1)).toEqual({ latitude: 17.39, longitude: 78.481 });
    const map = page.getByRole("region", { name: "Map" });
    const { width, height } = (await map.boundingBox())!;
    await map.click({ position: { x: width / 2 + 40, y: height / 2 - 60 } });
    await expect.poll(() => pins.length).toBe(2);
    expect(pins[1]!.latitude).toBeCloseTo(17.396, 3);
    await expect(page.getByText(`Asked for ${pins[1]!.latitude}.`)).toBeVisible();
  });

  test("an address Google does not know is typed, with the pin put on the map", async ({ page }) => {
    const { pins } = await simulateGoogle(page);
    await page.goto("/catering/book");
    await field(page).fill("Blue Gate House");
    await expect(page.getByText("No match.")).toBeVisible();
    await page.getByRole("button", { name: "Can’t find it? Place the pin on the map" }).click();
    await expect(page.getByText("Drag the pin to your entrance, or tap the map there.")).toBeVisible();
    await dragPin(page, 40, 30);
    await expect.poll(() => pins.length).toBe(1);
    await expect(address(page)).toHaveValue("Blue Gate House");
    await expect(pincode(page)).toHaveValue("500001");
    await page.getByRole("button", { name: "Use this address" }).click();
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
  });

  test("a map that Google refuses for this website leaves the page working", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await simulateGoogle(page);
    await page.unroute("https://maps.googleapis.com/**");
    await simulateGoogleMap(page, true);
    await page.goto("/profile");
    await enterCode(page, newPhone());
    await page.getByRole("button", { name: "Add an address" }).click();
    await field(page).fill("test towers");
    await page.getByRole("option", { name: /Test Towers/ }).click();
    await expect(page.getByText("The map cannot be shown right now.")).toBeVisible();
    await page.waitForTimeout(500);
    await address(page).fill("5 Refused Street");
    await page.getByLabel("Who receives the food").fill("Receiver");
    await page.getByLabel("Mobile number").fill("9000000001");
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page.getByRole("heading", { name: "5 Refused Street" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("when Google fails, everything can still be typed", async ({ page }) => {
    await simulateGoogle(page);
    const error = { status: 503, json: { error: { code: "PLACES_UNAVAILABLE", message: "Address suggestions are not available right now. Please type your address." } } };
    await page.route("**/api/v1/places/choice", (route) => route.fulfill(error));
    await page.goto("/profile");
    await enterCode(page, newPhone());
    await page.getByRole("button", { name: "Add an address" }).click();
    await field(page).fill("test road");
    await page.getByRole("option", { name: /Warangal/ }).click();
    await expect(page.getByText("We could not look that address up right now.")).toBeVisible();
    await page.route("**/api/v1/places/suggestions", (route) => route.fulfill(error));
    await page.route("**/api/v1/places/at", (route) => route.fulfill(error));
    await page.unroute("https://maps.googleapis.com/**");
    await page.route("https://maps.googleapis.com/**", (route) => route.abort());
    await field(page).fill("test street 5");
    await expect(page.getByText("Address suggestions are not available right now.")).toBeVisible();
    await page.getByRole("button", { name: "Choose on the map" }).click();
    await expect(page.getByText("The map cannot be shown right now.")).toBeVisible();
    await page.getByLabel("Who receives the food").fill("Receiver");
    await page.getByLabel("Mobile number").fill("9000000001");
    await address(page).fill("5 Test Street");
    await page.getByLabel("City").fill("Hyderabad");
    await pincode(page).fill("500001");
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page.getByRole("heading", { name: "5 Test Street" })).toBeVisible();
  });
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
  async function simulateGeoapify(page: Page, status = 200, distance = 8) {
    const searches: URLSearchParams[] = [];
    const pins: URLSearchParams[] = [];
    await page.route("https://maps.geoapify.com/**", (route) => route.fulfill({ contentType: "image/png", body: TILE }));
    await page.route("https://api.geoapify.com/**", async (route) => {
      const { searchParams: query, pathname } = new URL(route.request().url());
      const isPin = pathname.endsWith("/reverse");
      (isPin ? pins : searches).push(query);
      if (status !== 200) return route.fulfill({ status, json: { statusCode: status, error: "Unauthorized", message: "Invalid apiKey" } });
      if (isPin) return route.fulfill({ json: { results: [{ ...base, name: undefined, housenumber: "9", street: "Pin Street", suburb: "Pin Nagar", postcode: "500001", distance }] } });
      const text = query.get("text")!;
      if (text === "kerala") return route.fulfill({ json: { results: [{ ...base, name: "Kerala", state: "Kerala", city: undefined, lat: 10.35, lon: 76.51, result_type: "state" }] } });
      if (text === "sri hostel madhapur") {
        const isFirst = pathname.endsWith("/autocomplete") && !query.has("type");
        if (!isFirst) await new Promise((done) => setTimeout(done, 1200));
        return route.fulfill({ json: { results: [isFirst ? { ...base, place_id: "s1", name: "Sri School", postcode: "800081" } : { ...base, place_id: "s2", name: "Sri Hostel", suburb: "Madhapur", postcode: "500081" }] } });
      }
      return route.fulfill({ json: { results: text.startsWith("test") ? results : text === "302001" ? [area] : [], query: {} } });
    });
    return { searches, pins };
  }
  const map = (page: Page) => page.getByRole("application", { name: /^Map/ });

  test("a visitor books with a suggested address, and its point on the map is sent", async ({ page, isMobile }) => {
    const { searches } = await simulateGeoapify(page);
    await page.goto("/catering/book?menu=festive-veg-spread");
    await page.getByLabel("Number of guests").fill("20");
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();
    const dates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
    await (isMobile ? dates.first() : dates.last()).click();
    await chooseSlot(page);
    await field(page).pressSequentially("Flat 402, test tow", { delay: 30 });
    const found = page.getByRole("listbox", { name: "Matching addresses" }).getByRole("option");
    await expect(found).toHaveCount(3); // Not the whole state.
    expect(Object.fromEntries(searches.at(-1)!)).toMatchObject({ text: "test tow", filter: "countrycode:in", format: "json" });
    expect(searches.some((query) => query.has("bias"))).toBe(false); // Nowhere in India comes first.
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
    await page.getByLabel("Email").fill("test@example.com");
    await continueBooking(page);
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
    await page.getByLabel("Email").fill("test@example.com");
    await page.getByLabel("I accept the cancellation policy").check();
    await signInToOrder(page, phone);
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/orders")), page.getByRole("button", { name: /^Place order for/ }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ address: { addressLine: "7, Test Road", pincode: "506002", latitude: 17.9689, longitude: 79.5941 } });
    await expect(page.getByText("7, Test Road, Warangal, Telangana 506002")).toBeVisible();
  });

  test("the pin is moved on the map, and its place is what we are sent", async ({ page, isMobile }) => {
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
    const drag = async () => {
      await page.mouse.move(box.x + 150, box.y + 100);
      await page.mouse.down();
      await page.mouse.move(box.x + 90, box.y + 60, { steps: 5 });
      await page.mouse.up();
    };
    if (isMobile) {
      // One finger scrolls the page and leaves the pin alone.
      await drag();
      await page.waitForTimeout(800);
      expect(pins).toHaveLength(1);
      await page.getByRole("button", { name: "Move the pin" }).click();
    }
    await drag();
    await expect.poll(() => pins.length).toBe(2);
    await expect(page.getByText("Detected address: 9, Pin Street, Pin Nagar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Use this address" })).toBeVisible();
    await expect(address(page)).toHaveValue("Flat 3, Blue Gate House");
    const last = pins.at(-1)!;
    expect(last.get("lat")).not.toBe(first.get("lat"));

    await signInToOrder(page, phone);
    await expect(page.getByText("Your pin goes to the driver")).toBeVisible();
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

  /** What the device answers, and when. Chromium's own simulation knows only one reading. */
  type Answer = { after: number; code: number } | { after: number; latitude: number; longitude: number; accuracy: number };
  const device = (page: Page, answers: Answer[]) =>
    page.evaluate((list) => {
      const timers: number[] = [];
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          watchPosition: (onReading: (p: object) => void, onProblem: (e: object) => void, options: object) => {
            Object.assign(window, { asked: options, isStopped: false });
            for (const answer of list) timers.push(window.setTimeout(() => ("code" in answer ? onProblem(answer) : onReading({ coords: answer, timestamp: Date.now() })), answer.after));
            return 1;
          },
          clearWatch: () => {
            Object.assign(window, { isStopped: true });
            timers.forEach((timer) => window.clearTimeout(timer));
          },
        },
      });
    }, answers);
  const here = (accuracy: number, after = 50, latitude = 17.412345) => ({ after, latitude, longitude: 78.456789, accuracy });
  const locateMe = (page: Page) => page.getByRole("button", { name: /^(Use my current location|Try again)$/ });

  test("the best of several positions sets the pin, exactly where the device says", async ({ page }) => {
    const { pins, searches } = await simulateGeoapify(page);
    await page.goto("/catering/book");
    await device(page, [here(1500, 50, 17.43), here(80, 900, 17.413), here(12, 1800)]);
    await locateMe(page).click();
    await expect(page.getByText("accurate to about 1.5 km")).toBeVisible();
    await expect(page.getByText("Looking for a better reading…")).toBeVisible();
    await expect(page.getByText("accurate to about 12 m")).toBeVisible();
    expect(await page.evaluate("asked")).toEqual({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
    expect(await page.evaluate("isStopped")).toBe(true);
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    await expect(page.getByText("Detected address: 9, Pin Street, Pin Nagar, Hyderabad, Telangana, 500001.")).toBeVisible();
    // Only the final place is looked up, and the pin stays there although the map has the address elsewhere.
    expect(pins.map((q) => [q.get("lat"), q.get("lon")])).toEqual([["17.412345", "78.456789"]]);
    await expect(page.getByText("Pin: 17.412345, 78.456789")).toBeVisible();
    await expect(map(page).locator("path.leaflet-interactive, svg path")).toHaveCount(1);
    await expectAccessible(page);
    await page.getByRole("button", { name: "Confirm this location" }).click();
    await expect(page.getByText("You confirmed this location.")).toBeVisible();
    // Now that we know where the customer is, places near there come first, and all others follow.
    await address(page).fill("test road");
    await expect.poll(() => searches.at(-1)?.get("bias")).toBe("proximity:78.46,17.41");
    expect(searches.at(-1)!.get("filter")).toBe("countrycode:in");
    // Nothing is sent while the pin's address is still to come.
    await page.keyboard.press("Escape");
    await map(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
    // A reload before the check keeps what was typed, and the map.
    await page.getByLabel("Number of guests").fill("35");
    await page.reload();
    await expect(page.getByLabel("Number of guests")).toHaveValue("35");
    await expect(map(page)).toBeVisible();
  });

  test("a rough position is not used until the customer confirms it, and a correct PIN code keeps the pin", async ({ page }) => {
    await simulateGeoapify(page);
    await page.goto("/profile");
    await enterCode(page, newPhone());
    const save = async () => {
      const [sent] = await Promise.all([page.waitForRequest((r) => ["POST", "PUT"].includes(r.method()) && r.url().includes("/account/addresses")), page.getByRole("button", { name: "Save address" }).click()]);
      return sent.postDataJSON() as object;
    };
    await page.getByRole("button", { name: "Add an address" }).click();
    await device(page, [here(900), { after: 700, code: 3 }]);
    await locateMe(page).click();
    await expect(page.getByText("This is only a rough position")).toBeVisible();
    await expect(page.getByText("near a window")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.getByLabel("Who receives the food").fill("Receiver");
    await page.getByLabel("Mobile number").fill("9000000001");
    expect(await save()).not.toHaveProperty("latitude");

    await page.getByRole("button", { name: /^Edit/ }).click();
    await device(page, [here(900), { after: 700, code: 3 }]);
    await locateMe(page).click();
    await page.getByText("This is only a rough position").waitFor();
    await page.getByRole("button", { name: "Confirm this location" }).click();
    await page.getByLabel("PIN code", { exact: true }).fill("500002");
    await expect(page.getByText("The map has PIN code 500001 at your pin.")).toBeVisible();
    await address(page).fill("Blue Gate Hostel");
    expect(await save()).toMatchObject({ addressLine: "Blue Gate Hostel", pincode: "500002", latitude: 17.412345, longitude: 78.456789 });
  });

  test("a refusal, no GPS and no answer are each explained, and can be tried again", async ({ page, context }) => {
    await simulateGeoapify(page);
    await page.goto("/catering/book");
    await locateMe(page).click(); // The browser's own refusal.
    await expect(page.getByText("Your browser does not let this website see your location.")).toBeVisible();
    for (const [code, text] of [[2, "Your device could not find its position."], [3, "Finding your position took too long."]] as const) {
      await device(page, [{ after: 50, code }]);
      await locateMe(page).click();
      await expect(page.getByText(text)).toBeVisible();
    }
    await expect(map(page)).toBeHidden();
    await page.reload();
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 17.41, longitude: 78.45, accuracy: 15 });
    await locateMe(page).click();
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    await expect(page.getByText("accurate to about 15 m")).toBeVisible();
  });

  test("an address far from the pin is called the nearest known one", async ({ page }) => {
    await simulateGeoapify(page, 200, 240);
    await page.goto("/catering/book");
    await device(page, [here(10)]);
    await locateMe(page).click();
    await expect(page.getByText("Nearest known address, about 240 m from the pin: Pin Street, Pin Nagar")).toBeVisible();
    await expect(address(page)).toHaveValue("Pin Street, Pin Nagar"); // Number 9 is somebody else's house.
  });

  test("the search covers India: states, wrong PIN codes and places the map does not know", async ({ page }) => {
    await simulateGeoapify(page);
    await page.goto("/catering/book");
    await field(page).fill("kerala");
    await page.getByRole("option", { name: /Kerala/ }).click();
    await expect(page.getByLabel("State (optional)")).toHaveValue("Kerala");
    await expect(page.getByLabel("City")).toHaveValue("");
    await expect(page.getByText("That is the area only.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm this location" })).toBeHidden();
    // Hyderabad has no 800081. What is found first is shown at once, and a better match then goes on top.
    await field(page).fill("sri hostel madhapur");
    const found = page.getByRole("listbox", { name: "Matching addresses" }).getByRole("option");
    await expect(found).toHaveText([/^Sri School.*Telangana$/]);
    await expect(page.getByText("Looking for more addresses…")).toBeVisible();
    await expect(found).toHaveText([/^Sri Hostel/, /^Sri School/]);
    await found.first().click();
    await expect(page.getByLabel("PIN code", { exact: true })).toHaveValue("500081");
    // Not on the map at all.
    await field(page).fill("nowhere hostel");
    await page.getByRole("button", { name: "Can’t find it? Place the pin on the map" }).click();
    await map(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Detected address: 9, Pin Street")).toBeVisible();
    await expect(field(page)).toHaveValue("nowhere hostel");
  });

  test("going back from the review keeps the pin, also when the address is reworded", async ({ page, isMobile }) => {
    await simulateGeoapify(page);
    await page.goto("/catering/book?menu=festive-veg-spread");
    await page.getByLabel("Number of guests").fill("20");
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();
    const dates = page.getByRole("group", { name: /20\d\d/ }).getByRole("button", { disabled: false });
    await (isMobile ? dates.nth(1) : dates.nth(-2)).click();
    await chooseSlot(page);
    await device(page, [here(10)]);
    await locateMe(page).click();
    await expect(address(page)).toHaveValue("9, Pin Street, Pin Nagar");
    await page.getByLabel("Name").fill("Browser Test");
    await page.getByLabel("Mobile number").fill(newPhone());
    await page.getByLabel("Email").fill("test@example.com");
    await continueBooking(page);
    await enterCode(page, newPhone());
    await page.getByRole("button", { name: "Change event details" }).click();
    await expect(page.getByText("Pin: 17.412345, 78.456789")).toBeVisible();
    await address(page).fill("Blue Gate Hostel");
    await continueBooking(page);
    await page.getByLabel("I accept the cancellation policy").check();
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/bookings")), page.getByRole("button", { name: "Confirm booking" }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ venue: { addressLine: "Blue Gate Hostel", latitude: 17.412345, longitude: 78.456789 } });
    await page.getByRole("button", { name: "Cancel request" }).click();
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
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
    await expect(page.getByText("We could not look up the address at the pin.")).toBeVisible();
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
