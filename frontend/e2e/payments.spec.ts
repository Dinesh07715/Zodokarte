import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { fillCheckout, signInToOrder } from "./forms";
import { canSignIn, newPhone, staffSignIn } from "./sign-in";

/** The API runs with PAYMENT_PROVIDER=mock. The Razorpay test replaces its window and the API's answers about it. */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

async function placeOrder(page: Page): Promise<string> {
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
  await signInToOrder(page, phone);
  await expect(page.getByText("We keep your snacks for 30 minutes until then.")).toBeVisible();
  await page.getByRole("button", { name: /^Place order for/ }).click();
  await expect(page.getByRole("heading", { name: "Pay for your order" })).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop()!;
}

test("an order is paid after a failed attempt, and staff refund part of it", async ({ page, browser }) => {
  const number = await placeOrder(page);
  await expect(page.getByText("Development only: simulated payment")).toBeVisible();
  await expect(page.getByText(/Please pay by/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Pay ₹280" }).click();
  await page.getByRole("button", { name: "Simulate a failure" }).click();
  await expect(page.getByText("The payment did not go through.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  await page.getByRole("button", { name: "Pay ₹280" }).click();
  await page.getByRole("button", { name: "Simulate a payment of ₹280" }).click();
  await expect(page.getByRole("heading", { name: "Your payment has arrived" })).toBeVisible();
  await expect(page.getByText("Paid so far: ₹280")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay / })).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancel order" })).toBeHidden();

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/orders/${number}`);
  await staffSignIn(staff);
  await staff.getByRole("link", { name: "₹280" }).click();
  await expect(staff.getByText("Simulated failure")).toBeVisible();
  await staff.getByLabel("Amount in rupees").fill("60");
  await expect(staff.getByRole("button", { name: "Refund" })).toBeDisabled();
  await staff.getByLabel("Reason").fill("One pack was damaged");
  await staff.getByRole("button", { name: "Refund" }).click();
  await expectAccessible(staff);
  await staff.getByRole("button", { name: "Yes, refund it" }).click();
  await expect(staff.getByText("Refunded: ₹60")).toBeVisible();
  await expect(staff.getByText("Partly refunded")).toBeVisible();
  await expect(staff.getByLabel("Amount in rupees")).toHaveValue("220.00");
  await staff.goto("/admin/payments");
  await staff.getByRole("main").getByRole("searchbox").fill(number);
  await staff.getByRole("main").getByRole("button", { name: "Search" }).click();
  await expect(staff.getByRole("link", { name: "₹280" })).toHaveCount(1);
  await expectAccessible(staff);
  await staffContext.close();

  await page.goto("/profile");
  await expect(page.getByText("Partly refunded: ₹60")).toBeVisible();
});

test("staff record money received in person", async ({ page, browser }) => {
  const number = await placeOrder(page);
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(`/admin/orders/${number}`);
  await staffSignIn(staff);
  await staff.getByLabel("Paid by").selectOption("UPI");
  await staff.getByRole("button", { name: "Record ₹280 received" }).click();
  await expect(staff.getByText("Paid so far: ₹280")).toBeVisible();
  await expect(staff.getByText("In person, upi")).toBeVisible();
  await staffContext.close();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your payment has arrived" })).toBeVisible();
});

test("Razorpay's window opens with our order, and only the API decides whether it is paid", async ({ page }) => {
  const number = await placeOrder(page);
  const bodies: unknown[] = [];
  let isPaid = false;
  let isClosed = false;
  await page.route("https://checkout.razorpay.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.Razorpay = class { constructor(o) { this.o = o; window.opened = o; } open() {
        window.closeIt = () => this.o.modal.ondismiss();
        window.payIt = () => this.o.handler({ razorpay_payment_id: "pay_1", razorpay_order_id: this.o.order_id, razorpay_signature: "f".repeat(64) }); } }`,
    }),
  );
  await page.route("**/api/v1/payments", (route) => route.fulfill({ json: { id: "p1", amount: "260.00", deadline: null, razorpay: { keyId: "rzp_test_key", orderId: "order_1", amountInPaise: 26000 } } }));
  await page.route("**/api/v1/payments/due*", (route) => route.fulfill({ json: { isAvailable: true, mode: "TEST", holdMinutes: 30, reviewBookingsFirst: true, purpose: isPaid ? null : "ORDER_FULL", amount: isPaid ? null : "260.00", deadline: null } }));
  await page.route("**/api/v1/payments/p1/*", (route) => {
    bodies.push([new URL(route.request().url()).pathname.split("/").pop(), route.request().postDataJSON()]);
    return route.fulfill(isPaid || isClosed ? { json: { isPaid } } : { status: 503, json: { error: { code: "PAYMENT_UNCLEAR", message: "We cannot see your payment yet." } } });
  });
  await page.reload();
  await expect(page.getByText("Test mode: no real money is taken")).toBeVisible();
  const pay = page.getByRole("button", { name: "Pay ₹260" });
  await pay.click();
  await expect.poll(() => page.evaluate("!!window.opened")).toBe(true);
  expect(await page.evaluate("({ key: opened.key, order_id: opened.order_id, amount: opened.amount, description: opened.description })")).toEqual({ key: "rzp_test_key", order_id: "order_1", amount: 26000, description: number });

  // Closing the window asks the API too, and leaves the button in place.
  await page.evaluate("closeIt()");
  await expect(page.getByText("We cannot see your payment yet.")).toBeVisible();
  // Razorpay knows of no payment: the customer is told, and can try again.
  isClosed = true;
  await page.evaluate("window.opened = null");
  await pay.click();
  await expect.poll(() => page.evaluate("!!window.opened")).toBe(true);
  await page.evaluate("closeIt()");
  await expect(page.getByText("The payment was not completed, and your booking or order is still here.")).toBeVisible();
  isClosed = false;
  await page.evaluate("window.opened = null");
  await pay.click();
  await expect.poll(() => page.evaluate("!!window.opened")).toBe(true);
  await page.evaluate("payIt()");
  await expect(page.getByText("We are waiting for your payment to arrive.")).toBeVisible();
  await expect(pay).toBeHidden();
  await expect(page.getByRole("heading", { name: "We have your order" })).toBeVisible();
  isPaid = true;
  await expect(page.getByRole("heading", { name: "Pay for your order" })).toBeHidden({ timeout: 10_000 });
  expect(bodies).toEqual([["check", null], ["check", null], ["confirm", { razorpay_payment_id: "pay_1", razorpay_order_id: "order_1", razorpay_signature: "f".repeat(64) }]]);
});

test("without online payment, the customer is told that we will be in touch", async ({ page }) => {
  await page.route("**/api/v1/payments/due*", (route) => route.fulfill({ json: { isAvailable: false, mode: "TEST", holdMinutes: 30, reviewBookingsFirst: true, purpose: "ORDER_FULL", amount: "260.00", deadline: null } }));
  await page.goto("/snacks/sample-dry-mixture");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await page.getByLabel("Delivery PIN code").fill("500001");
  await page.getByRole("button", { name: "Check" }).click();
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  const phone = newPhone();
  await fillCheckout(page, phone);
  await signInToOrder(page, phone);
  await page.getByRole("button", { name: /^Place order for/ }).click();
  await expect(page.getByText("Nothing has been paid yet. We will contact you about the payment.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay / })).toBeHidden();
});
