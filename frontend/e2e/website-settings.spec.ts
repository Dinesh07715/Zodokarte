import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { canSignIn, staffSignIn } from "./sign-in";

/**
 * What the owner sets here changes pages that all other tests use, so these run after them, one by one:
 * see playwright.config.ts.
 */
test.skip(!canSignIn, "needs API_LOG, STAFF_EMAIL and STAFF_PASSWORD: see the root README");
test.describe.configure({ mode: "default" });

const unique = (what: string) => `Sample ${what} ${randomUUID().slice(0, 8)}`;
async function openAdmin(page: Page, path: string) {
  await page.goto(path);
  await staffSignIn(page);
  await expect(page.getByRole("banner")).toBeVisible();
}

test("an offer moves across the home page and opens once in front of it", async ({ page, browser, isMobile }) => {
  const title = unique("offer");
  await openAdmin(page, "/admin/offers");
  await page.getByRole("button", { name: "Add offer" }).click();
  const form = page.getByRole("form", { name: "New offer" });
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("More about it").fill("Ten percent off all snacks this week.");
  // A reload loses nothing.
  await page.reload();
  await expect(page.getByText("We kept what you had typed.")).toBeVisible();
  await expect(form.getByLabel("Title")).toHaveValue(title);
  await form.getByLabel("Button").selectOption("Leads to snacks");
  await expectAccessible(page);
  await form.getByRole("button", { name: "Add offer" }).click();
  await expect(page.getByRole("button", { name: `Change ${title}` })).toBeVisible();
  await page.reload();
  await expect(form).toHaveCount(0);

  const visitor = await (await browser.newContext()).newPage();
  const dialog = visitor.getByRole("dialog", { name: "Offer for you" });
  await expect(async () => {
    await visitor.goto("/");
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(dialog.getByRole("heading", { name: title })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "See snacks" })).toHaveAttribute("href", "/snacks");
  await expectAccessible(visitor);
  await visitor.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const strip = visitor.getByRole("region", { name: "Offers" });
  await expect(strip.getByRole("listitem").first()).toHaveText(`${title}: Ten percent off all snacks this week.`);
  await expectAccessible(visitor);
  // Nothing on the page is wider than the screen.
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (!isMobile) await strip.getByRole("button", { name: "Stop the moving offers" }).click();
  await visitor.reload();
  await visitor.waitForTimeout(1500);
  await expect(dialog).toBeHidden();
  await strip.getByRole("button", { name: "See offers" }).click();
  await dialog.getByRole("button", { name: "Continue to the website" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: `Change ${title}` }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText("No offers yet.")).toBeVisible();
  await expect(async () => {
    await visitor.goto("/");
    await expect(strip).toHaveCount(0, { timeout: 1000 });
  }).toPass();
});

test("the owner adds a type of event, and its guests start at its own minimum", async ({ page, browser }) => {
  const name = unique("event");
  await openAdmin(page, "/admin/events");
  await expect(page.getByRole("button", { name: "Change Weddings" })).toBeVisible();
  await page.getByRole("button", { name: "Add event" }).click();
  const form = page.getByRole("form", { name: "New event" });
  await form.getByLabel("Name").fill("Weddings");
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(form.getByText("There is already an event with this name.")).toBeVisible();
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Fewest guests").fill("50");
  await form.getByLabel("Festive Veg Spread").check();
  await expectAccessible(page);
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("50 guests or more");

  const visitor = await (await browser.newContext()).newPage();
  const card = visitor.getByRole("link", { name: `See menus for ${name.toLowerCase()}` });
  await expect(async () => {
    await visitor.goto("/");
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass();
  await card.click();
  await expect(visitor.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(visitor.getByText("For 50 guests or more.")).toBeVisible();
  await expect(visitor.getByRole("main").getByRole("heading", { level: 2, name: "Grand Wedding Spread" })).toHaveCount(0);
  await visitor.getByRole("main").getByRole("link", { name: /^Book Now.*Festive Veg Spread/ }).click();
  const guests = visitor.getByLabel("Number of guests");
  await expect(guests).toHaveValue("50");
  await expect(visitor.getByText(`Your event: ${name}`)).toBeVisible();
  await guests.fill("20");
  await expect(visitor.getByText(/Enter a number from 50 to/)).toBeVisible();
  await expectAccessible(visitor);
  // For any other event the menu's own minimum counts again.
  await visitor.goto("/catering/book?menu=festive-veg-spread");
  await expect(guests).not.toHaveValue("50");

  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("button", { name: `Change ${name}` })).toHaveCount(0);

  // One the website knows by itself goes as well, and can be added again.
  await page.getByRole("button", { name: "Delete Housewarmings" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("button", { name: "Change Housewarmings" })).toHaveCount(0);
  const housewarmings = visitor.getByRole("link", { name: "See menus for housewarmings" });
  await expect(async () => {
    await visitor.goto("/");
    await expect(visitor.getByRole("link", { name: "See menus for weddings" })).toBeVisible({ timeout: 1000 });
    await expect(housewarmings).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Add event" }).click();
  await form.getByLabel("Name").fill("Housewarmings");
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(page.getByRole("button", { name: "Change Housewarmings" })).toHaveCount(1);
});

test("an event shows only its own menus, which can be added from it", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const [name, menu] = [unique("event"), unique("event menu")];
  await openAdmin(page, "/admin/events");
  await page.getByRole("button", { name: "Add event" }).click();
  const eventForm = page.getByRole("form", { name: "New event" });
  await eventForm.getByLabel("Name").fill(name);
  await eventForm.getByRole("button", { name: "Add event" }).click();
  const row = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Change ${name}` }) });
  await expect(row).toContainText("No menus yet");

  // Without one it says so, and does not show the menus of others.
  const visitor = await (await browser.newContext()).newPage();
  const card = visitor.getByRole("link", { name: `See menus for ${name.toLowerCase()}` });
  await expect(async () => {
    await visitor.goto("/");
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass();
  await card.click();
  await expect(visitor.getByText(`There is no set menu for ${name} yet.`)).toBeVisible();
  await expect(visitor.getByRole("main").getByRole("link", { name: /^Book Now/ })).toHaveCount(0);
  await expectAccessible(visitor);
  const address = visitor.url();

  await row.getByRole("link", { name: `Add menu for ${name}` }).click();
  const form = page.getByRole("form", { name: "Add menu" });
  await expect(form.getByLabel(name, { exact: true })).toBeChecked();
  await form.getByLabel("Name", { exact: true }).fill(menu);
  await form.getByLabel("Price per person, in rupees").fill("150");
  await form.getByLabel("Fewest guests").fill("10");
  await form.getByLabel("White Rice", { exact: true }).check();
  await expectAccessible(page);
  await form.getByRole("button", { name: "Add menu to the website" }).click();
  await expect(page.getByRole("heading", { name: menu, level: 1 })).toBeVisible();

  const onSite = (title: string) => visitor.getByRole("main").getByRole("article").filter({ has: visitor.getByRole("heading", { name: title }) }).getByRole("link", { name: /^Book Now/ });
  await expect(async () => {
    await visitor.goto(address);
    await expect(onSite(menu)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(visitor.getByRole("main").getByRole("link", { name: /^Book Now/ })).toHaveCount(1);
  await visitor.goto("/catering");
  await expect(onSite(menu)).toBeVisible();

  // Taken off the event, it stays under Catering.
  await expect(page.getByRole("checkbox", { name, exact: true })).toBeChecked();
  await page.getByRole("checkbox", { name, exact: true }).uncheck();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(async () => {
    await visitor.goto(address);
    await expect(visitor.getByText(`There is no set menu for ${name} yet.`)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await visitor.goto("/catering");
  await expect(onSite(menu)).toBeVisible();

  await page.getByRole("button", { name: `Delete ${menu}` }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page).toHaveURL(/\/admin\/menus$/);
  await page.goto("/admin/events");
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("button", { name: `Change ${name}` })).toHaveCount(0);
});

test("today's menu is switched off and on", async ({ page, browser }) => {
  await openAdmin(page, "/admin/daily-menu");
  const visitor = await (await browser.newContext()).newPage();
  const section = visitor.getByRole("heading", { name: "Today's kitchen menu" });
  const footer = visitor.getByRole("contentinfo").getByRole("link", { name: "Today's Menu" });
  await visitor.goto("/");
  await expect(section).toBeVisible();
  await page.getByRole("button", { name: "Switch it off" }).click();
  await expect(page.getByRole("button", { name: "Switch it on" })).toBeVisible();
  await expectAccessible(page);
  await expect(async () => {
    await visitor.goto("/");
    await expect(section).toHaveCount(0, { timeout: 1000 });
    await expect(footer).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(async () => {
    await visitor.goto("/today-menu");
    await expect(visitor.getByRole("heading", { level: 1 })).not.toHaveText("Today's kitchen menu", { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Switch it on" }).click();
  await expect(page.getByRole("button", { name: "Switch it off" })).toBeVisible();
  await expect(async () => {
    await visitor.goto("/today-menu");
    await expect(visitor.getByRole("heading", { level: 1, name: "Today's kitchen menu" })).toBeVisible({ timeout: 1000 });
  }).toPass();
});
