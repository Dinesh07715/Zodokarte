import { expect, test } from "@playwright/test";
import { expectAccessible } from "./accessibility";

const PAGES = ["/", "/catering", "/categories/sweets", "/categories/weddings", "/photo-credits", "/catering/make-your-own", "/catering/bagara-special", "/catering/book?menu=bagara-special", "/snacks", "/snacks?search=sample&sort=price-low", "/cart", "/checkout", "/today-menu", "/reviews", "/track", "/about", "/contact", "/terms", "/login", "/admin/login"];

for (const path of PAGES) {
  test(`${path} is accessible and fits the screen`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));

    // An admin test adds one of these for a moment. It does not exist.
    await page.route(/_next\/image\?url=https%3A%2F%2Fres\.cloudinary\.com/, (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toHaveCount(1);
    await expectAccessible(page);
    expect(problems).toEqual([]);
  });
}

test("the categories are events and a menu of one's own, not kinds of dish", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Shop by categories" }) });
  await expect(section.getByRole("link", { name: /^See menus for/ })).not.toHaveCount(0);
  await expect(section.getByRole("heading", { level: 3 }).last()).toHaveText("Make your own menu");
  await expect(page.getByText(/choose by dish/i)).toHaveCount(0);
  await section.getByRole("link", { name: "Choose your dishes" }).click();
  await expect(page.getByRole("heading", { name: "Make your own menu", level: 1 })).toBeVisible();
  await page.goto("/catering");
  await expect(page.getByText(/choose by dish/i)).toHaveCount(0);
});

test("each snack category leads to its own snacks, and Shop All to all of them", async ({ page }) => {
  for (const path of ["/", "/snacks"]) {
    await page.goto(path);
    const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Snack categories" }) });
    await expect(section.getByRole("link").first()).toHaveText("Shop All");
    await section.getByRole("link", { name: "Traditional Andhra Snacks" }).click();
    await expect(page).toHaveURL(/\/snacks\?category=traditional-andhra-snacks#snacks-list$/);
    await expect(page.locator("#snacks-list").getByRole("heading", { name: "Traditional Andhra Snacks", level: 2 })).toBeInViewport();
    await expect(page.getByRole("link", { name: "Sample dry mixture" }).filter({ visible: true })).toBeVisible();
    await page.getByRole("link", { name: "Shop All" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/snacks#snacks-list$/);
    await expect(page.getByRole("heading", { name: "All snacks" })).toBeVisible();
  }
});

test("reviews come first on the home page, and customers can send one", async ({ page }) => {
  for (const path of ["/", "/catering", "/snacks"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Customer reviews" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Write a review" })).toHaveAttribute("href", "/reviews");
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Customer reviews");
  await page.getByRole("link", { name: "Write a review" }).click();
  await expect(page.getByRole("heading", { name: "Customer reviews", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to write a review" })).toHaveAttribute("href", "/login?next=%2Freviews");
});

test("the page of a kind of dish has only the menus with it", async ({ page }) => {
  await page.goto("/categories/breads");
  await expect(page.getByRole("heading", { name: "Breads", level: 1 })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Festive Veg Spread" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Everyday Veg Meal" })).toHaveCount(0);
});

test("an event leads to the menus that suit it, best first", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See menus for weddings" }).click();
  await expect(page).toHaveURL(/\/categories\/weddings$/);
  await expect(page.getByRole("heading", { name: "Weddings", level: 1 })).toBeVisible();
  await expect(page.getByRole("article").first()).toContainText("Grand Wedding Spread");
  await expect(page.getByRole("article").filter({ hasText: "Everyday Veg Meal" })).toHaveCount(0);
  // The others, and not the one that is open.
  await expect(page.getByRole("link", { name: /^See menus for (?!sample)/ })).toHaveCount(5);
  await page.getByRole("link", { name: "See menus for office lunches" }).click();
  await expect(page.getByRole("article").first()).toContainText("Everyday Veg Meal");
});

test("every internal link leads somewhere", async ({ request }) => {
  const queue = ["/"];
  const seen = new Set(queue);
  for (const path of queue) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    for (const [, href] of (await response.text()).matchAll(/<a [^>]*href="(\/[^"#]*)"/g)) {
      const link = href!.replaceAll("&amp;", "&");
      if (!seen.has(link)) queue.push(link);
      seen.add(link);
    }
  }
  expect(seen.size).toBeGreaterThan(20);
});

test("while online booking is closed, the chosen menu goes into an enquiry or a WhatsApp message", async ({ page }) => {
  await page.route("**/api/v1/bookings/window", (route) => route.fulfill({ json: { isOpen: false, today: "2026-12-25" } }));
  await page.goto("/catering/bagara-special");
  await page.getByRole("link", { name: "Book this menu" }).click();
  await expect(page.getByRole("link", { name: "Send details on WhatsApp" })).toHaveAttribute("href", /Menu%3A%20Bagara%20Special/);
  await page.getByRole("button", { name: "Send a booking enquiry" }).click();
  await expect(page.getByRole("dialog").getByLabel("Message (optional)")).toHaveValue(/^Menu: Bagara Special\n/);
});

test("unknown addresses say so and stay out of search results", async ({ page }) => {
  expect((await page.goto("/nope"))?.status()).toBe(404);
  for (const path of ["/catering/nope", "/categories/nope", "/snacks/nope"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
});

test("the phone menu opens, closes with Escape and closes after navigating", async ({ page, isMobile }) => {
  test.skip(!isMobile, "The desktop header shows every link");
  await page.goto("/");
  const nav = page.locator("#mobile-nav");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await nav.getByRole("link", { name: "Snacks" }).click();
  await expect(page).toHaveURL(/\/snacks$/);
  await expect(nav).toBeHidden();
});

test("the header fits small phones", async ({ page }) => {
  for (const width of [320, 360, 390, 432]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/cart");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBe(width);
  }
});

test("every customer page carries the kitchen's name and its logo, undistorted", async ({ page }) => {
  for (const path of ["/", "/login", "/snacks"]) {
    await page.goto(path);
    await expect(page.getByRole("banner").getByRole("link", { name: "Three Womens Kitchen" })).toBeVisible();
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    for (const logo of [page.getByRole("banner").locator("img"), page.getByRole("contentinfo").getByRole("img", { name: "Three Womens Kitchen logo" })]) {
      await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      const { width, height } = (await logo.boundingBox())!;
      expect(width).toBeCloseTo(height, 0);
      expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth === img.naturalHeight)).toBe(true);
    }
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Authentic South Indian Flavours for Every Celebration");
  await expect(page.getByRole("main").getByText("by Three Womens Kitchen", { exact: true })).toBeVisible();
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Three Womens Kitchen");
});

test("the catering page says when each meal is delivered", async ({ page }) => {
  await page.goto("/catering");
  const times = page.locator("section", { has: page.getByRole("heading", { name: "Delivery times" }) });
  for (const text of ["Breakfast (tiffin)", "7:00 am to 10:00 am", "Lunch", "Evening tiffin", "4:00 pm to 6:00 pm", "Dinner"]) await expect(times.getByText(text, { exact: true })).toBeVisible();
});

test("the header fits a small laptop", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop only");
  for (const width of [1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    // Text is not equally wide on every computer, and an uploaded logo is wider than the name.
    await page.addStyleTag({ content: "header * { letter-spacing: 0.4px }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // Measured again if the header is being drawn anew at that moment.
    await expect(async () => {
      // Nothing overlaps: the last link ends before the cart begins.
      const nav = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
      const cart = (await page.getByRole("banner").getByRole("link", { name: /^Cart/ }).boundingBox())!;
      const logo = (await page.getByRole("banner").getByRole("link").first().boundingBox())!;
      expect(nav.x + nav.width).toBeLessThanOrEqual(cart.x);
      expect(logo.x + logo.width).toBeLessThanOrEqual(nav.x);
      // The row keeps to the page margins: as far from the right edge as from the left.
      const book = (await page.getByRole("banner").getByRole("link", { name: "Book an Event" }).boundingBox())!;
      expect(width - book.x - book.width).toBeGreaterThanOrEqual(logo.x - 1);
    }).toPass({ timeout: 5000 });
  }
});
