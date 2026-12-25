import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { staffSignIn } from "./sign-in";

const settings = async (page: Page) => (await (await page.request.get("/api/v1/settings/public")).json()) as Record<string, string>;

test("WhatsApp and call links use the owner's numbers on every kind of page", async ({ page }) => {
  await page.goto("/");
  const own = await settings(page);
  const chat = `https://wa.me/${own["business.whatsapp"]!.slice(1)}?text=`;
  for (const [path, about] of [["/", "catering"], ["/catering", "catering"], ["/catering/bagara-special", "catering"], ["/catering/book", "catering"], ["/snacks", "snacks"], ["/contact", "question"]] as const) {
    await page.goto(path);
    const main = page.getByRole("main");
    const href = await main.getByRole("link", { name: "Chat on WhatsApp" }).getAttribute("href");
    expect(href, path).toContain(chat);
    expect(decodeURIComponent(href!), path).toContain(about);
    await expect(main.getByRole("link", { name: "Call us" })).toHaveAttribute("href", `tel:${own["business.phone"]}`);
    await expect(main.getByRole("button", { name: "Request a callback" })).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Call us" })).toHaveAttribute("href", `tel:${own["business.phone"]}`);
  }
});

test("the header offers the same ways to get in touch", async ({ page, isMobile }) => {
  await page.goto("/");
  await page.getByRole("button", { name: isMobile ? "Open menu" : "Ways to contact us" }).click();
  const menu = page.locator(isMobile ? "#mobile-nav" : "#contact-menu");
  await expect(menu.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\d+\?text=/);
  await expect(menu.getByRole("link", { name: "Call us" })).toHaveAttribute("href", /^tel:\+/);
  await expectAccessible(page);
  await menu.getByRole("button", { name: "Request a callback" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(menu).toBeHidden();
});

test("the callback form can be closed, fits small screens and explains mistakes", async ({ page }) => {
  await page.goto("/catering");
  const open = page.getByRole("main").getByRole("button", { name: "Request a callback" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Request a callback" });
  await expect(dialog.getByLabel("What is it about?")).toHaveValue("CATERING");
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await page.setViewportSize({ width: 320, height: 560 });
  await open.click();
  await dialog.getByRole("button", { name: "Request a callback" }).click();
  for (const problem of ["Enter your name.", "Enter a 10-digit Indian mobile number.", "Choose a day.", "Choose a time."]) await expect(dialog.getByText(problem)).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y + box.height).toBeLessThanOrEqual(560);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("a callback request reaches the staff, who work through it", async ({ page, isMobile }) => {
  test.skip(!process.env.STAFF_EMAIL, "Needs a staff account");
  const phone = `9${String(Date.now()).slice(-9)}`;
  const name = `Callback ${isMobile ? "phone" : "desktop"} ${phone.slice(-4)}`;
  await page.goto("/snacks");
  await page.getByRole("main").getByRole("button", { name: "Request a callback" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your name").fill(name);
  await dialog.getByLabel("Mobile number").fill(phone);
  await dialog.getByLabel("Day").fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByLabel("Time").fill("11:30");
  await dialog.getByLabel("Message (optional)").fill("Do you make murukku?");

  // The connection drops once. Nothing typed is lost, and sending again makes one request.
  await page.route("**/api/v1/callbacks", (route) => route.abort(), { times: 1 });
  await dialog.getByRole("button", { name: "Request a callback" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Request a callback" }).click();
  await expect(dialog.getByRole("heading", { name: "We have your request" })).toBeFocused();
  await expect(dialog.getByText(/11:30 am/)).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Done" }).click();

  await page.goto("/admin/callbacks");
  await staffSignIn(page);
  await page.getByLabel("Name or phone").fill(phone);
  await page.getByRole("main").getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("link", { name })).toHaveCount(1);
  await expectAccessible(page);
  await page.getByRole("link", { name }).click();
  await expect(page.getByText("Do you make murukku?")).toBeVisible();
  await expect(page.getByRole("link", { name: "Call customer" })).toHaveAttribute("href", `tel:+91${phone}`);
  await expect(page.getByRole("link", { name: "WhatsApp customer" })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/91${phone}\\?text=`));
  await page.getByRole("button", { name: "Mark as contacted" }).click();
  await page.getByLabel("New note").fill("Asked for two packs");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Asked for two packs")).toBeVisible();
  await page.getByRole("button", { name: "Mark as completed" }).click();
  await expect(page.getByRole("paragraph").filter({ hasText: /^Completed$/ })).toBeVisible();
  await expectAccessible(page);
});

test("the owner sets business hours and callback rules", async ({ page, isMobile }) => {
  test.skip(!process.env.STAFF_EMAIL, "Needs a staff account");
  test.skip(isMobile, "One browser is enough, because the settings are shared");
  await page.goto("/admin/settings");
  await staffSignIn(page);
  await page.getByLabel("Days ahead", { exact: true }).fill("21");
  await page.getByRole("button", { name: "Save Days ahead" }).click();
  await expect(page.getByRole("button", { name: "Save Days ahead" })).toBeHidden();
  expect((await settings(page))["callbacks.daysAhead"]).toBe(21);
  await page.getByLabel("Days ahead", { exact: true }).fill("14");
  await page.getByRole("button", { name: "Save Days ahead" }).click();
  await expect(page.getByRole("button", { name: "Save Days ahead" })).toBeHidden();

  // Half a day is refused, in words.
  await page.getByLabel("Monday, from").fill("09:00");
  await page.getByRole("button", { name: "Save Business hours" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not saved" })).toBeVisible();
  expect((await settings(page))["business.hours"]).toBeNull();
});
