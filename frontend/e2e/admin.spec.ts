import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { isLoaded } from "./forms";
import { canSignIn, enterCode, newPhone, staffSignIn } from "./sign-in";

test.skip(!canSignIn, "needs API_LOG, STAFF_EMAIL and STAFF_PASSWORD: see the root README");

const unique = (what: string) => `Sample ${what} ${randomUUID().slice(0, 8)}`;

async function openAdmin(page: Page, path: string) {
  await page.goto(path);
  await staffSignIn(page);
  await expect(page.getByRole("banner")).toBeVisible();
}

test("every new admin page loads and is accessible", async ({ page }) => {
  test.slow();
  await openAdmin(page, "/admin");
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  for (const [path, heading] of [
    ["dashboard", "Dashboard"], ["reports", "Reports"], ["dishes", "Catering products"], ["daily-menu", "Daily menu"], ["snack-categories", "Snack categories"], ["menus/new", "Add menu"], ["products/new", "Add product"],
    ["customers", "Customers"], ["staff", "Staff"], ["profile", "My profile"], ["reviews", "Reviews"], ["offers", "Offers"], ["events", "Types of events"],
  ] as const) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await isLoaded(page);
    await expectAccessible(page);
  }
});

test("a new menu is seen by visitors at once, and gone at once when hidden", async ({ page }) => {
  const [name, category, dish] = [unique("menu"), unique("kind"), unique("dish")];
  await openAdmin(page, "/admin/menus");
  await page.getByRole("link", { name: "Add menu" }).last().click();
  const form = page.getByRole("form", { name: "Add menu" });
  await form.getByLabel("Name", { exact: true }).fill(name);
  await form.getByLabel("Category", { exact: true }).selectOption("Add a new category…");
  await form.getByLabel("New category").fill(category);
  await form.getByLabel("Price per person, in rupees").fill("123.50");
  await form.getByLabel("Fewest guests").fill("15");
  await form.getByRole("button", { name: "Add menu to the website" }).click();
  await expect(form.getByText("Please choose at least one dish.")).toBeVisible();
  await form.getByLabel("White Rice", { exact: true }).check();
  await form.getByLabel("Tomato Pappu", { exact: true }).check();
  // A dish the kitchen did not have yet, without leaving the page.
  await form.getByLabel("New dish").fill(dish);
  await form.getByLabel("Kind of dish").selectOption("Sweets");
  await form.getByRole("button", { name: "Add dish" }).click();
  await expect(form.getByLabel(dish, { exact: true })).toBeChecked();
  await expect(form.getByRole("heading", { name: "2. Dishes, 3 chosen" })).toBeVisible();
  // A reload loses nothing of it.
  await page.reload();
  await expect(page.getByText("We kept what you had typed.")).toBeVisible();
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect(form.getByLabel("New category")).toHaveValue(category);
  await expect(form.getByLabel(dish, { exact: true })).toBeChecked();
  await expectAccessible(page);
  await form.getByRole("button", { name: "Add menu to the website" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  // Each category names what is in it.
  await page.goto("/admin/menus");
  const inCategory = (title: string) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Change ${title}`, exact: true }) });
  await expect(inCategory("Rice")).toContainText("White Rice");
  await expect(inCategory("Rice")).toContainText("Pulihara");
  await expect(inCategory("Sweets")).toContainText(dish);
  await expect(inCategory(category)).toContainText(name);
  await expectAccessible(page);
  await page.goto("/admin/menus");
  await expect(page.getByRole("heading", { name: category, level: 2 })).toBeVisible();
  await page.getByRole("link", { name }).click();
  await page.getByRole("link", { name: "See it on the site" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByText("₹123.50").first()).toBeVisible();
  const address = page.url();

  await page.goto(address.replace("/catering/", "/admin/menus/"));
  await page.getByLabel("Price per person, in rupees").fill("130");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(async () => expect(await (await page.request.get(address)).text()).toContain("₹130")).toPass({ timeout: 8000 });
  // Every page made from the same content is still served whole, as search engines ask for it.
  for (const other of ["/", "/catering", "/catering/grand-wedding-spread", "/snacks"]) {
    const res = await page.request.get(other);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("<h1");
  }
  // Only for tiffin: the booking form offers those meals alone, each with its own times.
  await page.getByLabel("Lunch", { exact: true }).uncheck();
  await page.getByLabel("Dinner", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(async () => expect(await (await page.request.get("/catering")).text()).toContain("For breakfast and evening tiffin")).toPass({ timeout: 8000 });
  const meals = page.getByRole("group", { name: "Meal", exact: true });
  await expect(async () => {
    await page.goto(address.replace("/catering/", "/catering/book?menu="));
    await expect(meals.getByRole("radio")).toHaveCount(2, { timeout: 2000 });
  }).toPass();
  await expect(meals.getByRole("radio", { name: "Breakfast 7:00 am to 10:00 am" })).toBeChecked();
  for (const time of ["7:00 am to 8:00 am", "8:00 am to 9:00 am", "9:00 am to 10:00 am"]) await expect(page.getByRole("radio", { name: time })).toBeVisible();
  await meals.getByRole("radio", { name: "Evening tiffin 4:00 pm to 6:00 pm" }).check();
  for (const time of ["4:00 pm to 5:00 pm", "5:00 pm to 6:00 pm"]) await expect(page.getByRole("radio", { name: time })).toBeVisible();
  await page.goto(address.replace("/catering/", "/admin/menus/"));
  await page.getByRole("button", { name: "Hide menu" }).click();
  await expect(page.getByText("Hidden from customers.")).toBeVisible();
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  // Shown and hidden from the list too.
  await page.goto("/admin/menus");
  await page.getByRole("button", { name: `Show ${name}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Hide ${name}`, exact: true })).toBeVisible();
  await expect(async () => expect((await page.request.get(address)).status()).toBe(200)).toPass({ timeout: 8000 });
  await page.getByRole("button", { name: `Hide ${name}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Show ${name}`, exact: true })).toBeVisible();
  await expect(async () => expect((await page.request.get(address)).status()).toBe(404)).toPass({ timeout: 8000 });
  // Deleted again, after a second press.
  const remove = async (what: string) => {
    await page.getByRole("button", { name: `Delete ${what}`, exact: true }).click();
    await page.getByRole("button", { name: "Keep it" }).click();
    await page.getByRole("button", { name: `Delete ${what}`, exact: true }).click();
    // The button beside it moves under the pointer and would be changing its colour.
    await page.mouse.move(0, 0);
    await expectAccessible(page);
    await page.getByRole("button", { name: "Yes, delete it" }).click();
    // Neither the button nor the question that takes its place.
    await expect(page.getByLabel(`Delete ${what}`, { exact: true })).toHaveCount(0);
  };
  await page.goto("/admin/menus");
  await page.getByRole("button", { name: "Delete Rice", exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Rice still has" })).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await remove(category);
  await expect(page.getByRole("link", { name })).toBeVisible();
  await remove(name);
  await page.goto("/admin/dishes");
  await remove(dish);
});

test("a breakfast menu is made on one page and has its own place on the website", async ({ page, isMobile }) => {
  test.skip(isMobile, "The common breakfast items have fixed names, so two runs at once would clash");
  const name = unique("breakfast");
  await openAdmin(page, "/admin/menus");
  await page.getByRole("link", { name: "Add breakfast menu" }).click();
  await expect(page.getByRole("heading", { name: "Add breakfast menu", level: 1 })).toBeVisible();
  const form = page.getByRole("form", { name: "Add menu" });
  await expect(form.getByLabel("Breakfast", { exact: true })).toBeChecked();
  await expect(form.getByLabel("Lunch", { exact: true })).not.toBeChecked();
  await form.getByLabel("Name", { exact: true }).fill(name);
  await form.getByLabel("Price per person, in rupees").fill("60");
  await form.getByLabel("Fewest guests").fill("10");
  const breakfast = form.getByRole("group", { name: "Breakfast dishes" });
  for (const dish of ["Idli", "Vada"]) {
    await breakfast.getByLabel(dish, { exact: true }).click();
    await expect(breakfast.getByLabel(dish, { exact: true })).toBeChecked();
  }
  // Any other item can be added, and any item deleted for good.
  const own = unique("ragi idli");
  await breakfast.getByLabel("Add a breakfast item").fill(own);
  await breakfast.getByRole("button", { name: "Add item" }).click();
  await expect(breakfast.getByLabel(own, { exact: true })).toBeChecked();
  await expect(form.getByRole("heading", { name: "2. Dishes, 3 chosen" })).toBeVisible();
  // An earlier run on the same database has deleted this one already.
  if ((await breakfast.getByLabel("Uttapam", { exact: true }).count()) === 0) {
    await breakfast.getByLabel("Add a breakfast item").fill("Uttapam");
    await breakfast.getByRole("button", { name: "Add item" }).click();
    await expect(breakfast.getByLabel("Uttapam", { exact: true })).toBeChecked();
  }
  for (const item of [own, "Uttapam"]) {
    await breakfast.getByRole("button", { name: `Delete ${item}`, exact: true }).click();
    await breakfast.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(breakfast.getByLabel(item, { exact: true })).toHaveCount(0);
  }
  await expect(form.getByRole("heading", { name: "2. Dishes, 2 chosen" })).toBeVisible();
  await page.reload();
  await expect(breakfast.getByLabel("Idli", { exact: true })).toBeChecked();
  await expect(breakfast.getByLabel("Uttapam", { exact: true })).toHaveCount(0);
  await expectAccessible(page);
  await form.getByRole("button", { name: "Add menu to the website" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const visitor = await page.context().newPage();
  await expect(async () => {
    await visitor.goto("/catering");
    await expect(visitor.locator("section", { has: visitor.getByRole("heading", { name: /^Breakfast (.+ )?menus$/ }) }).getByRole("heading", { name })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectAccessible(visitor);
  // Everything goes again, so that the next run finds the same.
  const remove = async (what: string) => {
    await page.getByRole("button", { name: `Delete ${what}`, exact: true }).click();
    await page.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(page.getByLabel(`Delete ${what}`, { exact: true })).toHaveCount(0);
  };
  await page.goto("/admin/menus");
  await remove(name);
  await page.goto("/admin/dishes");
  for (const dish of ["Idli", "Vada"]) await remove(dish);
  await page.goto("/admin/menus");
  await remove("Breakfast");
});

test("a deleted menu goes from pages that visitors have open", async ({ page, browser }) => {
  test.slow();
  const name = unique("short-lived menu");
  await openAdmin(page, "/admin/menus/new");
  const form = page.getByRole("form", { name: "Add menu" });
  await form.getByLabel("Name", { exact: true }).fill(name);
  await form.getByLabel("Price per person, in rupees").fill("99");
  await form.getByLabel("Fewest guests").fill("10");
  await form.getByLabel("White Rice", { exact: true }).check();
  await form.getByRole("button", { name: "Add menu to the website" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  // One visitor returns to the page, the other only keeps looking at it.
  const context = await browser.newContext();
  const [returning, looking] = [await context.newPage(), await context.newPage()];
  for (const visitor of [returning, looking]) {
    await visitor.goto("/");
    await expect(visitor.getByRole("heading", { name })).toBeVisible();
    await visitor.goto("/catering");
    await expect(visitor.getByRole("heading", { name })).toBeVisible();
  }
  await page.goto("/admin/menus");
  await page.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  await returning.waitForTimeout(3000);
  await returning.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(returning.getByRole("heading", { name })).toHaveCount(0);
  // Nor does it come back on another page.
  await returning.getByRole("banner").getByRole("link", { name: "Home", exact: true }).first().click();
  await expect(returning).toHaveURL(/\/$/);
  await expect(returning.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(returning.getByRole("heading", { name })).toHaveCount(0);
  await expect(looking.getByRole("heading", { name })).toHaveCount(0, { timeout: 45_000 });
  await context.close();
});

test("a review is shown to visitors, and gone when deleted", async ({ page }) => {
  const words = unique("review");
  await openAdmin(page, "/admin/reviews");
  const form = page.getByRole("form", { name: "Add a review" });
  await form.getByLabel("Customer’s name").fill("Sample guest");
  await form.getByLabel(/^Rating/).selectOption("5");
  await form.getByLabel("What they said").fill(words);
  await form.getByLabel(/^A customer said this/).check();
  await form.getByRole("button", { name: "Add review" }).click();
  const review = page.getByRole("listitem").filter({ hasText: words });
  await expect(review).toBeVisible();
  for (const path of ["/", "/catering", "/snacks"]) await expect(async () => expect(await (await page.request.get(path)).text()).toContain(words)).toPass({ timeout: 8000 });
  await review.getByRole("button", { name: /^Delete/ }).click();
  await expect(review).toHaveCount(0);
  await expect(async () => expect(await (await page.request.get("/")).text()).not.toContain(words)).toPass({ timeout: 8000 });
});

test("visitors cannot clear what the website has stored, and customers only the reviews", async ({ page, request }) => {
  expect((await request.post("/refresh-content")).status()).toBe(401);
  expect((await request.post("/refresh-content", { headers: { cookie: "session=wrong" } })).status()).toBe(403);
  await page.goto("/login");
  await enterCode(page, newPhone());
  await expect(page).toHaveURL(/my-bookings/);
  expect((await page.request.post("/refresh-content")).status()).toBe(204);
});

test("a dish is added with a photograph that goes straight to Cloudinary", async ({ page }) => {
  const name = unique("dish");
  await page.route("**/api/v1/admin/uploads", (route) =>
    route.fulfill({ json: route.request().method() === "GET" ? { isConnected: true } : { url: "https://api.cloudinary.com/v1_1/demo/image/upload", fields: { folder: "zodokarte/dishes", signature: "signed" } } }),
  );
  let sent = "";
  await page.route("https://api.cloudinary.com/**", (route) => {
    sent = route.request().postData() ?? "";
    return route.fulfill({ json: { secure_url: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.route("**/_next/image?*", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  await openAdmin(page, "/admin/dishes");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Category").selectOption("Sweets");
  await page.getByLabel("Upload from device").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByText("Choose a JPG, PNG or WebP photograph.")).toBeVisible();
  await page.getByLabel("Upload from device").setInputFiles({ name: "dish.jpg", mimeType: "image/jpeg", buffer: Buffer.from("photo bytes") });
  await expect(page.getByAltText("The chosen photograph")).toBeVisible();
  expect(sent).toContain("signed");
  expect(sent).toContain("photo bytes");
  // A link does as well: Cloudinary fetches the picture. Pressing Enter does not send the form.
  await page.getByRole("button", { name: "Remove photograph" }).click();
  const link = page.getByLabel("Or paste the link of a picture");
  await link.fill("a picture");
  await page.getByRole("button", { name: "Use link" }).click();
  await expect(page.getByText("Paste the whole link of the picture.")).toBeVisible();
  await link.fill("https://example.com/dish.jpg");
  await link.press("Enter");
  await expect(page.getByAltText("The chosen photograph")).toBeVisible();
  expect(sent).toContain("https://example.com/dish.jpg");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByRole("searchbox", { name: "Find a product" }).fill(name);
  await expect(page.getByText("On no menu")).toBeVisible();
  // Out of use again, so that it does not pile up in the lists.
  await page.getByRole("button", { name: `Change ${name}` }).click();
  await page.getByLabel(/^In use/).uncheck();
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Hidden. On no menu")).toBeVisible();
});

test.describe("photos of categories", () => {
  // They are saved together, so one after the other.
  test.describe.configure({ mode: "default" });

  test("the owner's photo replaces the drawing of a category, and goes again", async ({ page, isMobile }) => {
    test.skip(isMobile, "All photos are saved together, so two runs at once would undo each other");
    const url = "https://res.cloudinary.com/demo/image/upload/sample.jpg";
    await page.route("**/api/v1/admin/uploads", (route) =>
      route.fulfill({ json: route.request().method() === "GET" ? { isConnected: true } : { url: "https://api.cloudinary.com/v1_1/demo/image/upload", fields: { folder: "zodokarte/site", signature: "signed" } } }),
    );
    await page.route("https://api.cloudinary.com/**", (route) => route.fulfill({ json: { secure_url: url }, headers: { "Access-Control-Allow-Origin": "*" } }));
    await page.route("**/_next/image?*", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
    await openAdmin(page, "/admin/menus");
    for (const [name, link] of [["Make your own menu", "Choose your dishes"]] as const) {
      const card = page.getByRole("form", { name: `Photo for ${name}` });
      await card.getByLabel("Upload from device").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("photo bytes") });
      await expect(card.getByAltText("The chosen photograph")).toBeVisible();
      const refreshed = page.waitForResponse("**/refresh-content");
      await card.getByRole("button", { name: `Save the photo for ${name}` }).click();
      await refreshed;
      await expect(card.getByRole("button", { name: /^Save/ })).toHaveCount(0);
      await expectAccessible(page);

      const visitor = await page.context().newPage();
      const picture = visitor.getByRole("listitem").filter({ has: visitor.getByRole("link", { name: link, exact: true }) }).locator(`img[src*="res.cloudinary.com"]`);
      await expect(async () => {
        await visitor.goto("/");
        await expect(picture).toHaveCount(1, { timeout: 1000 });
      }).toPass();
      await card.getByRole("button", { name: "Remove photograph" }).click();
      await card.getByRole("button", { name: `Save the photo for ${name}` }).click();
      await expect(async () => {
        await visitor.goto("/");
        await expect(picture).toHaveCount(0, { timeout: 1000 });
      }).toPass();
      await visitor.close();
    }
  });

  test("a new snack category with a photo is seen by customers at once", async ({ page, isMobile }) => {
    test.skip(isMobile, "All photos are saved together, so two runs at once would undo each other");
    const name = unique("snack kind");
    const url = "https://res.cloudinary.com/demo/image/upload/sample.jpg";
    await page.route("**/api/v1/admin/uploads", (route) =>
      route.fulfill({ json: route.request().method() === "GET" ? { isConnected: true } : { url: "https://api.cloudinary.com/v1_1/demo/image/upload", fields: { folder: "zodokarte/site", signature: "signed" } } }),
    );
    await page.route("https://api.cloudinary.com/**", (route) => route.fulfill({ json: { secure_url: url }, headers: { "Access-Control-Allow-Origin": "*" } }));
    await page.context().route("**/_next/image?*", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
    await openAdmin(page, "/admin/snack-categories");
    await page.getByLabel("New category").fill(name);
    await page.getByLabel("Upload from device").first().setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("photo bytes") });
    await expect(page.getByAltText("The chosen photograph")).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(page.getByRole("button", { name: `Change ${name}` })).toBeVisible();
    await expect(page.getByAltText("The chosen photograph")).toHaveCount(0);

    const visitor = await page.context().newPage();
    const link = visitor.getByRole("link", { name, exact: true });
    for (const path of ["/", "/snacks"]) {
      await expect(async () => {
        await visitor.goto(path);
        await expect(link.locator(`img[src*="res.cloudinary.com"]`)).toHaveCount(1, { timeout: 1000 });
      }).toPass();
    }
    await link.click();
    await expect(visitor.getByText("No snacks here yet. Please check back soon.")).toBeVisible();

    await page.getByRole("button", { name: `Change ${name}` }).click();
    const form = page.getByRole("form", { name: `Change ${name}` });
    await form.getByRole("button", { name: "Remove photograph" }).click();
    await form.getByRole("button", { name: "Save" }).click();
    // Without its photo it stays, until it is hidden.
    await expect(async () => {
      await visitor.goto("/");
      await expect(link).toHaveCount(1, { timeout: 1000 });
      await expect(link.locator(`img[src*="res.cloudinary.com"]`)).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await page.getByRole("button", { name: `Change ${name}` }).click();
    await form.getByLabel("Shown on the website").uncheck();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(async () => {
      await visitor.goto("/");
      await expect(link).toHaveCount(0, { timeout: 1000 });
    }).toPass();
  });
});

test("a daily menu is planned, published, marked sold out and deleted", async ({ page, isMobile }) => {
  await openAdmin(page, "/admin/daily-menu");
  // Phone and desktop run at the same time, so each has its own day.
  const day = page.getByRole("list", { name: "Days" }).getByRole("button").nth(isMobile ? 5 : 6);
  await day.click();
  // Left behind if an earlier run was interrupted.
  const remove = page.getByRole("button", { name: "Delete this day’s menu" });
  if (await remove.isVisible()) await remove.click();
  await expect(day).toContainText("No menu");
  await page.getByLabel("White Rice", { exact: true }).check();
  await page.getByLabel("Tomato Pappu", { exact: true }).check();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(day).toContainText("Draft");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(day).toContainText("Published");
  await page.getByLabel("Tomato Pappu available").uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.reload();
  await day.click();
  await expect(page.getByLabel("Tomato Pappu sold out")).not.toBeChecked();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Delete this day’s menu" }).click();
  await expect(day).toContainText("No menu");
});

test("many days are closed at once and shown in the calendar", async ({ page, isMobile }) => {
  await openAdmin(page, "/admin/availability");
  const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + (isMobile ? 7 : 8), 1)).toISOString().slice(0, 7);
  const form = page.getByRole("form", { name: "Many days at once" });
  await form.getByLabel("First day").fill(`${month}-10`);
  await form.getByLabel("Last day").fill(`${month}-12`);
  await form.getByLabel("Why").fill("Test holiday");
  await form.getByRole("button", { name: "Save these days" }).click();
  await expect(form.getByText("Saved.")).toBeVisible();
  for (let i = 0; i < (isMobile ? 7 : 8); i++) await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("button", { name: /lunch holiday; .*dinner holiday/ })).toHaveCount(3);
  await expectAccessible(page);
  await form.getByLabel("Make them").selectOption("OPEN");
  await form.getByRole("button", { name: "Save these days" }).click();
  await expect(page.getByRole("button", { name: /holiday/ })).toHaveCount(0);
  const halves = ["Breakfast and lunch", "Evening tiffin and dinner"];
  await expect(page.getByLabel("Meal", { exact: true }).getByRole("option")).toHaveText(halves);
  await expect(form.getByLabel("Meals").getByRole("option")).toHaveText(["All meals", ...halves.map((meal) => `Only ${meal.toLowerCase()}`)]);
  await page.goto("/admin/settings");
  await expect(page.getByLabel("Lunch delivery time", { exact: true })).toBeVisible();
  for (const meal of ["Breakfast", "Evening tiffin"]) await expect(page.getByLabel(`${meal} delivery time`, { exact: true })).toBeVisible();
});

test("a customer is found, suspended and let in again", async ({ page, browser }) => {
  const phone = newPhone();
  const customer = await (await browser.newContext()).newPage();
  await customer.goto("/login");
  await enterCode(customer, phone);
  await expect(customer).toHaveURL(/my-bookings/);

  await openAdmin(page, "/admin/dashboard");
  await page.getByRole("searchbox", { name: "Search bookings, orders and customers" }).fill(phone);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("main").getByRole("link", { name: phone }).click();
  await expect(page.getByRole("heading", { name: "No name yet" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Suspend account" }).click();
  await expect(page.getByText("Suspended: cannot sign in")).toBeVisible();
  await customer.reload();
  await expect(customer).toHaveURL(/\/login/);
  await page.getByRole("button", { name: "Reactivate account" }).click();
  await expect(page.getByRole("button", { name: "Suspend account" })).toBeVisible();
});

test("a super admin adds staff, who see less and choose their own password", async ({ page, browser }) => {
  test.slow();
  const email = `${randomUUID().slice(0, 8)}@example.com`;
  await openAdmin(page, "/admin/staff");
  const form = page.getByRole("form", { name: "Add a person" });
  await form.getByLabel("Name").fill("Sample staff");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("First password").fill("first long password");
  await form.getByRole("button", { name: "Add person" }).click();
  const row = page.getByRole("listitem").filter({ hasText: email });
  await expect(row.getByText("Has not signed in yet")).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  const signIn = async (password: string) => {
    await staff.getByLabel("Email").fill(email);
    await staff.getByLabel("Password").fill(password);
    await staff.getByRole("button", { name: "Sign in" }).click();
  };
  await staff.goto("/admin/login");
  await signIn("first long password");
  await expect(staff.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(staff.getByText("Pending bookings")).toBeVisible();
  await expect(staff.getByText("Total revenue")).toHaveCount(0);
  // Only what they work with: the orders of both kinds, the stock and the customers.
  await expect(staff.locator("#admin-nav a")).toHaveText([/^Dashboard/, /^Catering/, /^Snacks/, /^Customers/]);
  for (const [path, heading] of [["bookings", "Bookings"], ["orders", "Snack orders"], ["products", "Products"], ["daily-menu", "Daily menu"]] as const) {
    await staff.goto(`/admin/${path}`);
    await expect(staff.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await isLoaded(staff);
    await expect(staff.getByRole("main").getByRole("alert")).toHaveCount(0);
    await expect(staff.getByRole("main").getByRole("link", { name: /^Add/ })).toHaveCount(0);
  }
  await staff.goto("/admin/reports");
  await expect(staff.getByRole("main").getByRole("alert")).toBeVisible();

  await staff.goto("/admin/profile");
  await staff.getByLabel("Current password").fill("first long password");
  await staff.getByLabel("New password", { exact: true }).fill("second long password");
  await staff.getByLabel("New password again").fill("something else");
  await expect(staff.getByText("This is not the same password.")).toBeVisible();
  await staff.getByLabel("New password again").fill("second long password");
  await staff.getByRole("button", { name: "Change password" }).click();
  await expect(staff.getByText("Your password is changed.")).toBeVisible();

  await row.getByRole("button", { name: "Suspend" }).click();
  await expect(row.getByText("suspended")).toBeVisible();
  await staff.goto("/admin/dashboard");
  await expect(staff).toHaveURL(/\/admin\/login/);
  await signIn("second long password");
  await expect(staff.getByRole("main").getByRole("alert")).toBeVisible();
});
