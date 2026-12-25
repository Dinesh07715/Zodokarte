import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { AxeResults } from "axe-core";

const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const PAGES = ["/", "/catering", "/catering/bagara-special", "/catering/book?menu=bagara-special", "/snacks", "/today-menu", "/about", "/contact", "/terms"];

for (const path of PAGES) {
  test(`${path} is accessible and fits the screen`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));

    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(axeSource);
    const { violations } = await page.evaluate(() => (window as unknown as { axe: { run(): Promise<AxeResults> } }).axe.run());
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    expect(problems).toEqual([]);
  });
}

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

test("booking carries the chosen menu into the WhatsApp message", async ({ page }) => {
  await page.goto("/catering/bagara-special");
  await page.getByRole("link", { name: "Book this menu" }).click();
  await expect(page.getByRole("link", { name: "Send details on WhatsApp" })).toHaveAttribute("href", /Menu%3A%20Bagara%20Special/);
});

test("unknown addresses say so and stay out of search results", async ({ page }) => {
  expect((await page.goto("/nope"))?.status()).toBe(404);
  await page.goto("/catering/nope");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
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
