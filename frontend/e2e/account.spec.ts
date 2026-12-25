import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { canSignIn, enterCode, newPhone, staffSignIn } from "./sign-in";

/** What customers keep in their account, and tracking. Needs the same as booking.spec.ts. */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

async function fillCart(page: Page, pincode: string) {
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill(pincode);
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
}

test("a customer keeps their details and addresses, and booking starts from them", async ({ page }) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?next=/);
  await enterCode(page, newPhone());
  await expect(page.getByText("You have no saved addresses yet.")).toBeVisible();
  await expect(page.getByText("No payments yet.")).toBeVisible();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Email (optional)").fill("test@example.com");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  const add = async (label: string, street: string) => {
    await page.getByRole("button", { name: "Add an address" }).click();
    const form = page.getByRole("form", { name: "New address" });
    await form.getByLabel("Name for this address").fill(label);
    await form.getByLabel("Who receives the food").fill("Receiver");
    await form.getByLabel("Mobile number").fill("9000000001");
    await form.getByLabel("Address", { exact: true }).fill(street);
    await form.getByLabel("City").fill("Hyderabad");
    await form.getByLabel("PIN code").fill("12");
    await form.getByRole("button", { name: "Save address" }).click();
    await expect(form.getByText("Enter a 6-digit PIN code.")).toBeVisible();
    await expectAccessible(page);
    await form.getByLabel("PIN code").fill("500050");
    await form.getByRole("button", { name: "Save address" }).click();
    await expect(page.getByRole("heading", { name: label })).toBeVisible();
  };
  await add("Home", "1 Test Street");
  await add("Office", "2 Test Street");
  await page.getByRole("button", { name: "Make default: Office" }).click();
  await expect(page.getByRole("button", { name: "Make default: Home" })).toBeVisible();
  await page.getByRole("button", { name: "Edit Home" }).click();
  await page.getByLabel("Landmark (optional)").fill("Temple");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByText("near Temple")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/catering/book?menu=festive-veg-spread");
  await page.getByLabel("Number of guests").fill("20");
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("group").getByRole("button", { disabled: false }).first().click();
  await page.getByRole("button", { name: "Choose a menu" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("2 Test Street");
  await expect(page.getByLabel("Email (optional)")).toHaveValue("test@example.com");
  await page.getByLabel("Saved address").selectOption("Home, 500050");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("1 Test Street");
  await expect(page.getByLabel("Landmark (optional)")).toHaveValue("Temple");
  await expectAccessible(page);
  await page.getByLabel("Saved address").selectOption("Another address");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Save this address in my account")).toBeVisible();

  await page.goto("/profile");
  await page.getByRole("button", { name: "Remove Office" }).click();
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByRole("heading", { name: "Office" })).toBeHidden();
  await expect(page.getByText("Default", { exact: true })).toHaveCount(1);
});

test("an order is tracked by its own customer only, and ordered again", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await fillCart(page, "500001");
  const phone = newPhone();
  await enterCode(page, phone);
  await page.getByLabel("Name").fill("Browser Test");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("City").fill("Hyderabad");
  await page.getByLabel("Save this address in my account").check();
  await page.getByLabel("I accept the cancellation policy").check();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Order again" })).toBeHidden();
  const number = new URL(page.url()).pathname.split("/").pop()!;

  // Someone else with the number learns nothing about it.
  const strangerContext = await browser.newContext();
  const stranger = await strangerContext.newPage();
  await stranger.goto("/track");
  await stranger.getByLabel("Order or booking number").fill("hello");
  await stranger.getByRole("button", { name: "Track", exact: true }).click();
  await expect(stranger.getByText("Enter the number as shown on your order")).toBeVisible();
  await expectAccessible(stranger);
  await stranger.getByLabel("Order or booking number").fill(number.toLowerCase().replace("-", " "));
  await stranger.getByRole("button", { name: "Track", exact: true }).click();
  await enterCode(stranger, newPhone());
  await expect(stranger).toHaveURL(new RegExp(`/my-orders/${number}$`));
  await expect(stranger.getByText("We could not find this order.")).toBeVisible();
  await expect(stranger.getByText("If you ordered with another mobile number")).toBeVisible();
  await expect(stranger.getByText("1 Test Street")).toHaveCount(0);
  await expectAccessible(stranger);
  await strangerContext.close();

  await page.goto("/track");
  await page.getByLabel("Order or booking number").fill(number);
  await page.getByRole("button", { name: "Track", exact: true }).click();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await page.getByRole("button", { name: "Order again" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("banner").getByRole("link", { name: "Cart, 2 packs" })).toBeVisible();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  // The address kept from the first order.
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("1 Test Street");
});

test("choosing an address elsewhere at checkout works the order out again", async ({ page }) => {
  await page.goto("/profile");
  await enterCode(page, newPhone());
  await page.getByRole("button", { name: "Add an address" }).click();
  const form = page.getByRole("form", { name: "New address" });
  await form.getByLabel("Who receives the food").fill("Receiver");
  await form.getByLabel("Mobile number").fill("9000000001");
  await form.getByLabel("Address", { exact: true }).fill("9 Far Street");
  await form.getByLabel("City").fill("Warangal");
  await form.getByLabel("PIN code").fill("506002");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByRole("heading", { name: "9 Far Street" })).toBeVisible();

  await fillCart(page, "500001");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("");
  const button = page.getByRole("button", { name: /^Place order for/ });
  const before = await button.textContent();
  // If the cart cannot be worked out, the far street must not end up beside the near PIN code.
  await page.route("**/api/v1/cart/pincode", (route) => route.abort(), { times: 1 });
  await page.getByLabel("Saved address").selectOption("9 Far Street, 506002");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("");
  await expect(page.getByRole("strong").filter({ hasText: "500001" })).toBeVisible();
  await page.getByLabel("Saved address").selectOption("Another address");
  await page.getByLabel("Saved address").selectOption("9 Far Street, 506002");
  await expect(button).not.toHaveText(before!);
  await expect(page.getByLabel("City")).toHaveValue("Warangal");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("9 Far Street");
  await expect(page.getByRole("strong").filter({ hasText: "506002" })).toBeVisible();
  await expectAccessible(page);
});

test("staff have no customer profile", async ({ page }) => {
  await page.goto("/admin/login");
  await staffSignIn(page);
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "You are signed in as staff" })).toBeVisible();
});
