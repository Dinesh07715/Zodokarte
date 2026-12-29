import { expect, test } from "@playwright/test";

// The header may have the cart and the session before the rest of the page wakes up.
for (const path of ["/cart", "/checkout", "/profile", "/track", "/catering/book?menu=bagara-special"]) {
  test(`${path} agrees with the server when answers arrive at once`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    await page.addInitScript(() => {
      const real = window.fetch;
      const user = { role: "CUSTOMER", name: "Asha", phone: "+919000000041", email: null };
      const cart = { isOpen: true, items: [], itemCount: 0, subtotal: "0.00", delivery: null, total: "0.00", canCheckout: false };
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith("/auth/session")) return Promise.resolve(Response.json({ user }));
        if (url.endsWith("/api/v1/cart")) return Promise.resolve(Response.json(cart));
        if (/\/api\/v1\/(orders|bookings)$/.test(url)) return Promise.resolve(Response.json([]));
        return real(input, init);
      };
    });
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await page.waitForTimeout(500);
    expect(problems.filter((p) => /418|hydrat/i.test(p))).toEqual([]);
  });
}
