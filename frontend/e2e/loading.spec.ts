import { expect, test, type Page, type Route } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { isLoaded } from "./forms";

const CUSTOMER = { role: "CUSTOMER", name: "Asha", phone: "+919000000041", email: null };
const OWNER = { role: "SUPER_ADMIN", name: "Owner", phone: null, email: "owner@example.com" };
const signedInAs = (page: Page, user: typeof CUSTOMER | typeof OWNER) => page.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { user } }));
const failure = { status: 400, json: { error: { code: "TEST", message: "This did not work." } } };
const skeleton = (page: Page) => page.locator("[data-loading]").filter({ visible: true });
const announced = (page: Page, label: string) => expect(skeleton(page).getByRole("status").filter({ hasText: `Loading ${label}…` })).toHaveCount(1);

/** Leaves the page that narrow. */
async function fitsSmallPhones(page: Page) {
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

/** Holds back the answers to these requests until told what to do with them. */
async function hold(page: Page, pattern: string | RegExp) {
  let decide!: (answer: (route: Route) => Promise<void>) => void;
  const answer = new Promise<(route: Route) => Promise<void>>((resolve) => (decide = resolve));
  await page.route(pattern, async (route) => (await answer)(route));
  return decide;
}

const window_ = "**/api/v1/bookings/window";
// Each page with the request it waits for, and what it says meanwhile.
const CUSTOMER_PAGES = [
  ["/my-bookings", "**/api/v1/bookings", "your bookings", "My bookings"],
  ["/my-bookings/123456789", "**/api/v1/bookings/123456789", "your booking", "Your booking"],
  ["/my-orders", "**/api/v1/orders", "your orders", "My orders"],
  ["/my-orders/123456789", "**/api/v1/orders/123456789", "your order", "Your order"],
  ["/profile", "**/api/v1/account/profile", "your details", "Profile"],
  ["/cart", "**/api/v1/cart", "your cart", "Your cart"],
  ["/checkout", "**/api/v1/cart", "the checkout", "Checkout"],
  ["/catering/book", window_, "the booking form", "Book an event"],
  ["/login", "**/api/v1/auth/methods", "the ways to sign in", "Sign in or create an account"],
  ["/snacks?search=a", "**/api/v1/snacks/products?*", "products", "South Indian snacks"],
] as const;

for (const [path, waitsFor, label, title] of CUSTOMER_PAGES) {
  test(`${path} shows its layout while it loads`, async ({ page }) => {
    await signedInAs(page, CUSTOMER);
    await hold(page, waitsFor);
    await page.goto(path);
    await announced(page, label);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(skeleton(page).locator(".skeleton").first()).toBeVisible();
    await expectAccessible(page);
    await fitsSmallPhones(page);
  });
}

test("the admin pages keep their navigation while they load", async ({ page }) => {
  test.slow();
  const size = page.viewportSize();
  await signedInAs(page, OWNER);
  await hold(page, /\/api\/v1\/admin\//);
  for (const [path, label] of [
    ["dashboard", "the dashboard"], ["bookings", "bookings"], ["bookings/123456789", "booking details"], ["orders", "snack orders"], ["orders/123456789", "order details"], ["menus", "menus"], ["products", "products"],
    ["customers", "customers"], ["delivery", "delivery settings"], ["payments", "payments"], ["availability", "bookings of this month"], ["dishes", "products"], ["settings", "settings"],
  ] as const) {
    if (size) await page.setViewportSize(size);
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole("banner").getByRole("searchbox")).toBeVisible();
    await announced(page, label);
    await expect(skeleton(page).locator(".skeleton").first()).toBeVisible();
    await expectAccessible(page);
    await fitsSmallPhones(page);
  }
});

test("a failed request says so, and Retry loads the page", async ({ page }) => {
  await signedInAs(page, CUSTOMER);
  let isBroken = true;
  await page.route("**/api/v1/bookings", (route) => route.fulfill(isBroken ? failure : { json: [] }));
  await page.goto("/my-bookings");
  await expect(page.getByRole("alert").filter({ hasText: "This did not work." })).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);
  await expectAccessible(page);
  isBroken = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("You have no bookings yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
});

test("the same goes for the admin pages, also when trying again fails", async ({ page }) => {
  await signedInAs(page, OWNER);
  let isBroken = true;
  await page.route(/\/api\/v1\/admin\//, (route) => route.fulfill(isBroken ? failure : { json: { items: [], total: 0, page: 1, pageSize: 20 } }));
  await page.goto("/admin/bookings");
  const retry = page.getByRole("main").getByRole("button", { name: "Retry" });
  await retry.click();
  await expect(page.getByRole("alert").filter({ hasText: "This did not work." })).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Bookings" })).toBeVisible();
  isBroken = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await isLoaded(page);
});

test("when the sign-in check fails, the page can still be loaded", async ({ page }) => {
  let isBroken = true;
  await page.route("**/api/v1/auth/session", (route) => route.fulfill(isBroken ? failure : { json: { user: CUSTOMER } }));
  await page.route("**/api/v1/orders", (route) => route.fulfill({ json: [] }));
  await page.goto("/my-orders");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  isBroken = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("You have no snack orders yet.")).toBeVisible();
});

test("quick answers show no skeleton, slow ones do", async ({ page }) => {
  await signedInAs(page, CUSTOMER);
  let wait = 0;
  await page.route("**/api/v1/bookings", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, wait));
    await route.fulfill({ json: [] });
  });
  /** How clearly a skeleton could be seen at most, while going there from another page. */
  const visit = async () => {
    await page.goto("/contact");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      const seen = window as unknown as { most: number };
      seen.most = 0;
      const look = () => {
        for (const area of document.querySelectorAll("[data-loading] > .appear-late")) seen.most = Math.max(seen.most, area.checkVisibility() ? Number(getComputedStyle(area).opacity) : 0);
        requestAnimationFrame(look);
      };
      look();
    });
    const link = page.getByRole("link", { name: /^(My bookings|My account)$/i }).filter({ visible: true }).first();
    if (!(await link.isVisible())) await page.getByRole("button", { name: /menu/i }).click();
    await link.click();
    await expect(page.getByText("You have no bookings yet.")).toBeVisible();
    return page.evaluate(() => (window as unknown as { most: number }).most);
  };
  expect(await visit()).toBeLessThan(0.1);
  wait = 1200;
  expect(await visit()).toBe(1);
});

test("a very slow answer is explained, and no connection is not waited for", async ({ page, context }) => {
  await signedInAs(page, CUSTOMER);
  await page.clock.install();
  const answer = await hold(page, "**/api/v1/cart");
  await page.goto("/cart");
  await announced(page, "your cart");
  await page.clock.runFor(9000);
  await expect(skeleton(page).getByRole("status")).toContainText("This takes longer than usual");
  answer((route) => route.abort());
  await context.setOffline(true);
  await page.clock.runFor(10_000);
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);
});

test("nothing moves for those who prefer less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await hold(page, "**/api/v1/cart");
  await page.goto("/cart");
  await announced(page, "your cart");
  await expect(skeleton(page).locator(".skeleton").first()).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length)).toBe(0);
});

test("a menu that is slow to open shows that it is on its way", async ({ page }) => {
  await page.goto("/catering");
  await page.waitForLoadState("networkidle");
  const release = await hold(page, /\/catering\/[a-z-]+\?.*_rsc/);
  const link = page.getByRole("link", { name: /^View Menu/ }).first();
  await link.click();
  await expect(link.locator("[data-link-hint]")).toBeVisible();
  release((route) => route.continue());
  await expect(page.getByRole("heading", { name: "What is served" })).toBeVisible();
});

test("a page left open during an update of the website loads the next one by itself", async ({ page }) => {
  // The scripts of the old version are gone until the page is loaded again.
  let isOld = false;
  let reloads = 0;
  await page.route("**/_next/static/chunks/**", (route) => (isOld ? route.fulfill({ status: 404, body: "" }) : route.continue()));
  await page.goto("/privacy-policy", { waitUntil: "domcontentloaded" });
  isOld = true;
  page.on("request", (request) => {
    if (!request.isNavigationRequest()) return;
    reloads++;
    isOld = false;
  });
  await page.getByRole("contentinfo").getByRole("link", { name: "Snacks", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "South Indian snacks", level: 1 })).toBeVisible();
  expect(reloads).toBe(1);
});
