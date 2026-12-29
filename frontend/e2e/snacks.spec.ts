import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { fillCheckout, signInToOrder, isLoaded } from "./forms";
import { canSignIn, newPhone, staffSignIn } from "./sign-in";

/** The whole snack ordering workflow in a real browser. Needs the same as booking.spec.ts. */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

const main = (page: Page) => page.getByRole("main");
const cartLink = (page: Page, packs: string) => page.getByRole("banner").getByRole("link", { name: `Cart, ${packs}` });

async function addToCart(page: Page, slug: string, packs = 1) {
  await page.goto(`/snacks/${slug}`);
  await page.getByLabel("Quantity").fill(String(packs));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
}
async function checkPincode(page: Page, pincode: string) {
  await page.getByLabel("Delivery PIN code").fill(pincode);
  await page.getByRole("button", { name: "Check" }).click();
}

/** The page itself never sends an order elsewhere. The button at the bottom of every page and the footer stay. */
async function staysOnSite(page: Page) {
  await expect(main(page).locator('a[href*="wa.me"], a[href="/contact"], a[href^="tel:"]').filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "WhatsApp us" })).toBeVisible();
}

test("snacks can be searched, filtered and sorted, and the result can be shared", async ({ page }) => {
  await page.goto("/snacks");
  await page.getByText("Filter and sort").filter({ visible: true }).click();
  await page.getByLabel("Distance from our kitchen").selectOption("Beyond 200 km");
  await expect(main(page).getByRole("link", { name: "Sample vacuum-packed snack" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Sample fresh snack" })).toBeHidden();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await page.getByLabel("Search snacks").fill("sample mixture");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("1 snack", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Search snacks")).toHaveValue("sample mixture");
  await expect(page.getByText("1 snack", { exact: true })).toBeVisible();
  await page.getByLabel("Search snacks").fill("zzz");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("Nothing matches.")).toBeVisible();
  await page.goto("/snacks?sort=price-high&search=sample&inStock=true");
  await expect(page.locator("#snacks-list").getByRole("listitem").first()).toContainText("vacuum-packed");
  await page.goto("/snacks/sample-sold-out-snack");
  await expect(page.getByRole("button", { name: "Out of stock" })).toBeDisabled();
});

test("a snack goes into the cart from its card, in the pack that was chosen", async ({ page }) => {
  await page.goto("/snacks");
  const card = page.getByRole("form", { name: "Sample dry mixture" });
  await expect(main(page).getByText("₹110", { exact: true })).toBeVisible();
  await card.getByRole("radio", { name: "500 g" }).check();
  await expect(main(page).getByText("₹200", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "More Sample dry mixture" }).click();
  await card.getByRole("button", { name: "Add Sample dry mixture to the cart" }).click();
  await expect(card.getByText("Added.")).toBeVisible();
  await expect(cartLink(page, "2 packs")).toBeVisible();
  await expect(page.getByRole("form", { name: "Sample sold-out snack" }).getByRole("button", { name: "Out of stock" })).toBeDisabled();
  await expectAccessible(page);
  await card.getByRole("link", { name: "See your cart" }).click();
  await expect(main(page).getByText("500 g, ₹200 each")).toBeVisible();
});

test("a customer orders snacks, and staff deliver them", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await page.goto("/snacks");
  await main(page).getByRole("link", { name: "Sample dry mixture" }).click();
  await expect(page.getByText("Delivered within 200 km, by road")).toBeVisible();
  await page.getByRole("radio", { name: /500 g/ }).check();
  await page.getByRole("button", { name: "One more" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(cartLink(page, "2 packs")).toBeVisible();
  await expectAccessible(page);
  await addToCart(page, "sample-fresh-snack");
  await page.getByRole("link", { name: "See your cart" }).click();

  // 150 km away: the dry mixture may go, the fresh snack may not.
  await checkPincode(page, "506002");
  await expect(page.getByText("150 km by road from our kitchen.")).toBeVisible();
  await expect(page.getByText("Cannot be sent to 506002")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Continue to checkout" })).toBeHidden();
  await expectAccessible(page);
  await checkPincode(page, "110001");
  await expect(page.getByText("We do not know the road distance to 110001 yet")).toBeVisible();
  await expect(page.getByText("Total without delivery")).toBeVisible();
  await staysOnSite(page);
  await checkPincode(page, "500001");
  // 2 × ₹200 + ₹90, and 10 km × ₹6 for delivery.
  await expect(page.getByText("₹550")).toBeVisible();
  await page.getByRole("group", { name: /Sample fresh snack/ }).getByRole("button", { name: "One more" }).click();
  await expect(page.getByText("₹640")).toBeVisible();
  await page.getByRole("button", { name: /Remove Sample fresh snack/ }).click();
  await expect(page.getByText("₹460")).toBeVisible();
  await page.getByRole("link", { name: "Continue to checkout" }).click();

  // Nobody has to sign in before the address and the bill are complete.
  await expect(page.getByText("10 km by road from our kitchen.").filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Review your order" }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Please accept the cancellation policy.")).toBeVisible();
  await expectAccessible(page);
  const phone = newPhone();
  await fillCheckout(page, phone);
  // Elsewhere we do not deliver online, and the form says so.
  await page.getByLabel("PIN code", { exact: true }).fill("110001");
  await expect(page.getByText("We do not know the road distance to 110001 yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review your order" })).toBeDisabled();
  await page.getByLabel("PIN code", { exact: true }).fill("500001");
  await signInToOrder(page, phone);
  // Everything once more: what, where to, and what it costs.
  await expect(page.getByText("1 Test Street, Hyderabad 500001")).toBeVisible();
  const bill = page.getByRole("region", { name: "Your order" });
  for (const text of ["2 × Sample dry mixture, 500 g", "₹200 each", "₹400", "₹60", "₹460"]) await expect(bill.getByText(text).first()).toBeVisible();
  await expect(page.getByText("You pay the full amount of ₹460 on the next page.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Change delivery details" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Delivery details" })).toBeVisible();
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("1 Test Street");
  await page.getByRole("button", { name: "Review your order" }).click();
  await expect(cartLink(page, "2 packs")).toBeVisible();
  // Two clicks at once make one order.
  const sent: string[] = [];
  page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/v1/orders") && sent.push(r.url()));
  await page.getByRole("button", { name: "Place order for ₹460" }).dblclick();

  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  expect(sent).toHaveLength(1);
  await expect(page.getByRole("button", { name: "Pay ₹460" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Cart", exact: true })).toBeVisible();
  await expectAccessible(page);
  const number = new URL(page.url()).pathname.split("/").pop()!;

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/orders/${number}`);
  await staffSignIn(staff);
  await expect(staff.getByRole("heading", { name: number })).toBeVisible();
  await expect(staff.getByRole("button", { name: "Cancel order" })).toBeDisabled();
  await expectAccessible(staff);
  await staff.getByLabel("Message to the customer").fill("Arriving this evening");
  await staff.getByRole("button", { name: "Accept order" }).click();
  for (const step of ["Start preparing", "Mark as packed", "Out for delivery", "Mark as delivered"]) await staff.getByRole("button", { name: step }).click();
  await expect(staff.getByRole("region", { name: "Change status" })).toBeHidden();
  await staffContext.close();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Delivered", level: 1 })).toBeVisible();
  await expect(page.getByText("Arriving this evening")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel order" })).toBeHidden();

  // Then they tell others how it was, and everybody can read it at once.
  await page.getByRole("link", { name: "Write a review" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByText("Sample dry mixture")).toBeVisible();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByRole("status").filter({ hasText: /./ })).toHaveCount(0);
  const words = `Sample words ${number}`;
  await form.getByRole("radio", { name: "4 stars" }).check({ force: true });
  await form.getByLabel("Your name").fill("Browser Test");
  await form.getByLabel("Your review").fill(words);
  await expectAccessible(page);
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByText("Thank you! Your review is on our website.")).toBeVisible();
  await expect(page.getByText(words)).toBeVisible();
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await expect(async () => {
    await visitor.goto("/reviews");
    await expect(visitor.getByText(words)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectAccessible(visitor);

  // The owner can take it off the website, but not change it.
  await visitor.goto("/admin/reviews");
  await staffSignIn(visitor);
  const row = visitor.getByRole("listitem").filter({ hasText: words });
  await expect(row.getByRole("link", { name: `Order ${number}` })).toBeVisible();
  await row.getByRole("button", { name: /^Hide/ }).click();
  await expect(row.getByText("Hidden")).toBeVisible();
  await expect(async () => {
    await page.goto("/reviews");
    await expect(page.getByRole("heading", { name: "Customer reviews", level: 1 })).toBeVisible();
    await expect(page.getByText(words)).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await row.getByRole("button", { name: /^Delete/ }).click();
  await expect(row).toHaveCount(0);
  await visitorContext.close();
});

test("problems are put right in the cart, and the order is paid and confirmed on the website", async ({ page }) => {
  await addToCart(page, "sample-fresh-snack");
  await page.getByRole("link", { name: "See your cart" }).click();
  const next = page.getByRole("link", { name: "Continue to checkout" });

  await checkPincode(page, "110001");
  await expect(page.getByText("so we cannot deliver there. Please check the PIN code, or try another one.")).toBeVisible();
  await expect(next).toBeHidden();
  await staysOnSite(page);
  await expectAccessible(page);

  // One pack is ₹90, and ₹100 is the least for this area.
  await checkPincode(page, "500001");
  const minimum = page.getByText("The minimum order for your area is ₹100. Please add snacks for ₹10 more.").filter({ visible: true });
  await expect(minimum).toBeVisible();
  await expect(next).toBeHidden();
  await staysOnSite(page);
  await main(page).getByRole("link", { name: "Add more snacks" }).click();
  await expect(page).toHaveURL(/\/snacks$/);
  // The checkout says the same to somebody who goes straight there.
  await page.goto("/checkout");
  await expect(minimum).toBeVisible();
  await expect(page.getByRole("button", { name: "Review your order" })).toBeDisabled();
  await main(page).getByRole("alert").getByRole("link", { name: "Change your cart" }).click();
  await page.getByRole("button", { name: "One more" }).click();
  await expect(minimum).toBeHidden();
  // 2 × ₹90, and 10 km × ₹6 for delivery.
  for (const text of ["₹60", "₹240"]) await expect(page.getByRole("region", { name: "Delivery and total" }).getByText(text)).toBeVisible();
  await staysOnSite(page);
  await next.click();

  const phone = newPhone();
  await fillCheckout(page, phone);
  await signInToOrder(page, phone);
  await page.getByRole("button", { name: "Place order for ₹240" }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await page.getByRole("button", { name: "Pay ₹240" }).click();
  await page.getByRole("button", { name: "Simulate a payment of ₹240" }).click();
  await expect(page.getByRole("heading", { name: "Your payment has arrived" })).toBeVisible();
  await expect(page.getByText("Order number").filter({ visible: true })).toContainText(new URL(page.url()).pathname.split("/").pop()!);
  for (const text of ["2 × Sample fresh snack", "1 Test Street, Hyderabad 500001", "Your order is placed and paid in full.", "Paid so far: ₹240. Left to pay: ₹0."]) await expect(page.getByText(text).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay / })).toBeHidden();
});

test("the address can wait until the checkout, which works out the delivery from it", async ({ page }) => {
  await addToCart(page, "sample-dry-mixture", 2);
  await page.getByRole("link", { name: "See your cart" }).click();
  await expect(page.getByText("Not known yet")).toBeVisible();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  const phone = newPhone();
  await fillCheckout(page, phone);
  await page.getByRole("button", { name: "Review your order" }).click();
  await expect(page.getByText("Enter a 6-digit PIN code.")).toBeVisible();
  await page.getByLabel("PIN code", { exact: true }).fill("500001");
  await expect(page.getByRole("region", { name: "Your order" }).getByText("₹280")).toBeVisible();
  await signInToOrder(page, phone);
  await page.getByRole("button", { name: "Place order for ₹280" }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay ₹280" })).toBeVisible();
});

test("a customer cancels an order and finds it in their account", async ({ page }) => {
  await addToCart(page, "sample-dry-mixture", 2);
  await page.goto("/cart");
  await checkPincode(page, "500001");
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  const phone = newPhone();
  await fillCheckout(page, phone);
  await signInToOrder(page, phone);
  await page.getByRole("button", { name: "Place order" }).click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This order is cancelled" })).toBeVisible();
  await main(page).getByRole("link", { name: "All my orders" }).click();
  await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
  await expect(page.getByRole("paragraph").filter({ hasText: /^Cancelled$/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "My Bookings" }).click();
  await expect(page.getByText("You have no bookings yet.")).toBeVisible();
});

test("while ordering is closed, snacks can be ordered on WhatsApp", async ({ page }) => {
  await page.route("**/api/v1/cart", (route) => route.fulfill({ json: { isOpen: false, items: [], itemCount: 0, subtotal: "0.00", delivery: null, total: "0.00", canCheckout: false } }));
  await page.goto("/snacks/sample-dry-mixture");
  await expect(page.getByRole("link", { name: "Order on WhatsApp" })).toHaveAttribute("href", /Sample%20dry%20mixture%2C%20250%20g/);
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeHidden();
});

test("the checkout says so when ordering closes meanwhile", async ({ page }) => {
  await addToCart(page, "sample-dry-mixture");
  await page.goto("/cart");
  await checkPincode(page, "500001");
  await expect(page.getByRole("link", { name: "Continue to checkout" })).toBeVisible();
  await page.route("**/api/v1/cart", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), isOpen: false, canCheckout: false } });
  });
  await page.goto("/checkout");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Online ordering is not open at the moment. Your cart is kept.");
  await expect(page.getByRole("button", { name: "Review your order" })).toBeDisabled();
});

test("the owner adds a product under a snack category, and customers find it there", async ({ page }) => {
  test.slow();
  const kind = `Sample kind ${randomUUID().slice(0, 8)}`;
  const name = `Sample test ${randomUUID().slice(0, 8)}`;
  await page.goto("/admin/products");
  await staffSignIn(page);
  await isLoaded(page);
  await expectAccessible(page);
  await page.getByRole("link", { name: "Add product" }).last().click();
  await expect(page.getByRole("heading", { name: "Add product", level: 1 })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name);
  const category = page.getByLabel("Category", { exact: true });
  // The dishes and events of catering are no snack categories.
  for (const one of ["Rice", "Dal", "Weddings"]) await expect(category.getByRole("option", { name: one, exact: true })).toHaveCount(0);
  await category.selectOption("Add a new category…");
  await page.getByLabel("New category").fill(kind);
  const size = (name: string) => page.getByRole("group", { name, exact: true });
  await page.getByRole("button", { name: "Add product to the website" }).click();
  await expect(page.getByText("Please enter the price of at least one size.")).toBeVisible();
  for (const [name, price, stock] of [["250 g", "0", "4"], ["500 g", "140", "3"]] as const) {
    await size(name).getByLabel("Price in rupees").fill(price);
    await size(name).getByLabel("Packs to sell").fill(stock);
  }
  await expect(page.getByText("Please choose how it can be packed.")).toBeVisible();
  await page.getByLabel("Travel-safe box").check();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Add product to the website" }).click();
  await expect(page.getByText("Enter a price in rupees above 0")).toBeVisible();
  // Tried again, it is still one product.
  await size("250 g").getByLabel("Price in rupees").fill("75.50");
  await page.getByRole("button", { name: "Add product to the website" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const stock = page.getByRole("group", { name: "Stock of 250 g" });
  await expect(stock.getByText("4 to sell")).toBeVisible();
  await stock.getByLabel("Packs").fill("2");
  await stock.getByRole("button", { name: "Add to stock" }).click();
  await expect(stock.getByText("6 to sell")).toBeVisible();
  await isLoaded(page);
  await expect(page.getByLabel("Category", { exact: true }).filter({ visible: true }).locator("option:checked")).toHaveText(kind);
  await expectAccessible(page);
  // The size left out is added later.
  const others = page.getByRole("form", { name: "Add the other sizes" });
  await expect(others.getByRole("group")).toHaveCount(1);
  await others.getByLabel("Price in rupees").fill("260");
  await others.getByLabel("Packs to sell").fill("2");
  await others.getByRole("button", { name: "Add these sizes" }).click();
  await expect(page.getByRole("group", { name: "Stock of 1 kg" }).getByText("2 to sell")).toBeVisible();
  await expect(others).toHaveCount(0);
  const slug = (await page.getByRole("link", { name: "See it on the site" }).getAttribute("href"))!.split("/").pop();
  expect(await (await page.request.get(`/api/v1/snacks/products/${slug}`)).json()).toMatchObject({ name, category: kind, fromPrice: "75.50", inStock: true });

  const visitor = await page.context().newPage();
  await expect(async () => {
    await visitor.goto("/snacks");
    await visitor.getByRole("link", { name: kind, exact: true }).click({ timeout: 1000 });
    await expect(visitor.locator("#snacks-list").getByRole("link", { name })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const card = visitor.getByRole("form", { name });
  for (const size of ["250 g", "500 g", "1 kg"]) await card.getByRole("radio", { name: size, exact: true }).check();
  await expectAccessible(visitor);
  await visitor.close();

  await page.goto("/admin/products");
  await expect(page.getByRole("region").or(page.locator("section")).filter({ has: page.getByRole("heading", { name: kind, exact: true }) }).getByRole("link", { name })).toBeVisible();
  // The page for the next product does not remember this one.
  await page.goto("/admin/products");
  await page.getByRole("link", { name: "Add product" }).last().click();
  await page.getByLabel("Name", { exact: true }).fill(`${name} again`);
  await page.getByLabel("Fresh", { exact: true }).check();
  await size("1 kg").getByLabel("Price in rupees").fill("9");
  await size("1 kg").getByLabel("Packs to sell").fill("1");
  await page.getByRole("button", { name: "Save, but keep it hidden" }).click();
  await expect(page.getByRole("heading", { name: `${name} again`, level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Snacks pages" }).getByRole("link", { name: "Products" }).click();
  await page.getByRole("link", { name: "Add product" }).last().click();
  await expect(page.getByLabel("Name", { exact: true }).filter({ visible: true })).toHaveValue("");
  await expect(page.getByLabel("Name", { exact: true }).filter({ visible: true })).toBeEnabled();
  await page.getByRole("navigation", { name: "Snacks pages" }).getByRole("link", { name: "Products" }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("button", { name: `Delete 1 kg of ${name}` }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("group", { name: "Stock of 1 kg" })).toHaveCount(0);
  await page.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  await page.mouse.move(0, 0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("heading", { name: "Snack products", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/v1/snacks/products/${slug}`)).status()).toBe(404);
});

const TARIFFS = {
  catering: { minCharge: "100", maxCharge: "1000", perKmCharge: "8" },
  snacks: { minCharge: "40", maxCharge: "180", perKmCharge: "6" },
};
test("the owner sets the delivery charges of catering and of snacks apart", async ({ page, isMobile }) => {
  await page.goto("/admin/delivery");
  await staffSignIn(page);
  const parts = { catering: page.getByRole("region", { name: "Catering delivery settings" }), snacks: page.getByRole("region", { name: "Snacks delivery settings" }) };
  const fields = (part: keyof typeof parts) => ["Minimum delivery charge, in ₹", "Maximum delivery charge, in ₹", "Charge per kilometre, in ₹"].map((name) => parts[part].getByLabel(name));
  const expectFields = async (part: keyof typeof parts, { minCharge, maxCharge, perKmCharge } = TARIFFS[part]) => {
    for (const [i, value] of [minCharge, maxCharge, perKmCharge].entries()) await expect(fields(part)[i]!).toHaveValue(value);
  };
  await expectFields("catering");
  await expectFields("snacks");
  // Each has its own service area too.
  await expect(parts.catering.getByLabel("Farthest event, in kilometres")).toBeVisible();
  await expect(parts.snacks.getByRole("group", { name: "Within 30 km" }).getByLabel("Minimum order, in rupees")).toHaveValue("100.00");
  await expect(parts.catering.getByText("For example: 5 km costs ₹100, 15 km costs ₹120, 30 km costs ₹240.")).toBeVisible();
  await expect(page.getByLabel(/free/i)).toHaveCount(0);
  await expectAccessible(page);

  // For real, with the figures as they are: other tests go by them.
  for (const part of ["catering", "snacks"] as const) {
    const [saved] = await Promise.all([page.waitForRequest((r) => r.method() === "PUT"), parts[part].getByRole("button", { name: `Save ${part} charges` }).click()]);
    expect(new URL(saved.url()).pathname).toBe(`/api/v1/admin/delivery/${part}`);
    expect(saved.postDataJSON()).toEqual(TARIFFS[part]);
    await expect(parts[part].getByRole("status")).toHaveText("Saved.");
  }

  // Nothing is sent that makes no sense.
  const puts: unknown[] = [];
  await page.route("**/api/v1/admin/delivery/*", async (route) => {
    puts.push([new URL(route.request().url()).pathname.split("/").pop(), route.request().postDataJSON()]);
    const now = (await (await page.request.get("/api/v1/admin/delivery")).json()) as { snacks: object };
    await route.fulfill({ json: { ...now, snacks: { ...now.snacks, tariff: route.request().postDataJSON() as object } } });
  });
  const [min, max, perKm] = fields("snacks") as [ReturnType<Page["getByLabel"]>, ReturnType<Page["getByLabel"]>, ReturnType<Page["getByLabel"]>];
  const save = parts.snacks.getByRole("button", { name: "Save snacks charges" });
  for (const [field, value, problem] of [[min, "181", "The maximum must not be below the minimum."], [min, "0", "Enter an amount above 0, such as 50."], [perKm, "", "Enter an amount, such as 8 or 8.50."]] as const) {
    const before = await field.inputValue();
    await field.fill(value);
    await save.click();
    await expect(parts.snacks.getByText(problem)).toBeVisible();
    await field.fill(before);
  }
  expect(puts).toEqual([]);

  // Catering keeps what somebody is typing while snacks are saved.
  await fields("catering")[0]!.fill("125");
  const changed = { minCharge: "45", maxCharge: "210.50", perKmCharge: isMobile ? "7" : "7.25" };
  await min.fill(changed.minCharge);
  await max.fill(changed.maxCharge);
  await perKm.fill(changed.perKmCharge);
  await save.click();
  await expect.poll(() => puts).toEqual([["snacks", changed]]);
  await expectFields("snacks", changed);
  await expectFields("catering", { ...TARIFFS.catering, minCharge: "125" });
  await page.unrouteAll({ behavior: "wait" });
});

test("delivery settings tell what is charged until the owner decides, and wait for a server from before", async ({ page }) => {
  let isOld = false;
  await page.route("**/api/v1/admin/delivery", async (route) => {
    const now = (await (await route.fetch()).json()) as { catering: object };
    const earlier = [{ minKm: 0, maxKm: 30, baseCharge: "40.00", perKmCharge: "2.00" }];
    await route.fulfill({ json: isOld ? { ...now, catering: undefined, snacks: undefined } : { ...now, catering: { ...now.catering, tariff: null, earlier }, snacks: { tariff: null, earlier: [] } } });
  });
  await page.goto("/admin/delivery");
  await staffSignIn(page);
  const catering = page.getByRole("region", { name: "Catering delivery settings" });
  await expect(catering.getByText("Within 30 km: ₹40 + ₹2 per km")).toBeVisible();
  // No figure is suggested.
  await expect(catering.getByLabel("Minimum delivery charge, in ₹")).toHaveValue("");
  await expect(page.getByText("Until you save charges here, snacks cannot be ordered.")).toBeVisible();
  isOld = true;
  await page.reload();
  await expect(page.getByText("The server is being updated.")).toBeVisible();
  await expect(page.getByRole("button", { name: /charges$/ })).toHaveCount(0);
});

test("the owner enters road distances, and sees what ordering needs", async ({ page, isMobile }) => {
  await page.goto("/admin/delivery");
  await staffSignIn(page);
  const pincode = isMobile ? "509001" : "509002";
  await page.getByLabel("PIN code", { exact: true }).fill(pincode);
  await page.getByLabel("Kilometres by road").fill("99.5");
  await page.getByRole("button", { name: "Save distance" }).click();
  await expect(page.getByText(`${pincode}: 99.5 km`)).toBeVisible();
  await page.getByRole("button", { name: `Remove ${pincode}` }).click();
  await expect(page.getByText(`${pincode}: 99.5 km`)).toBeHidden();

  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { name: "Snack ordering is open" })).toBeVisible();
  await page.getByLabel("Snack cancellation policy").fill("");
  await page.getByRole("button", { name: "Save Snack cancellation policy" }).click();
  await expect(page.getByText("Snack ordering still needs: Snack cancellation policy")).toBeVisible();
  await page.getByLabel("Kitchen location", { exact: true }).fill("17.4");
  await page.getByRole("button", { name: "Save Kitchen location" }).click();
  await expect(page.getByText("Not saved.")).toHaveCount(2);
  await page.goto("/admin/orders");
  await isLoaded(page);
  await expectAccessible(page);
});
