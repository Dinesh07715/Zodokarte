import { expect, test } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { canSignIn, staffSignIn } from "./sign-in";

/** The API runs with EMAIL_PROVIDER=console and WHATSAPP_PROVIDER=console. */
test.skip(!canSignIn, "Set API_LOG, STAFF_EMAIL and STAFF_PASSWORD");

test("the owner rewords a message and goes back to the standard wording", async ({ page, isMobile }) => {
  await page.goto("/admin/messages/wording");
  await staffSignIn(page);
  // Each size changes its own message, because they run side by side.
  const title = isMobile ? "Catering delivered" : "Snack order delivered";
  await page.getByText(title, { exact: true }).click();
  const form = page.getByRole("form", { name: `${title}, Email` });
  const text = form.getByLabel("Text");
  const standard = await text.inputValue();
  await expect(form.getByRole("button", { name: "Save" })).toBeDisabled();
  await text.fill("Thank you, {{naam}}!");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("This message cannot use {{naam}}.")).toBeVisible();
  await expectAccessible(page);
  await text.fill("Thank you, {{name}}!");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("button", { name: "Back to standard" })).toBeVisible();
  await page.reload();
  await page.getByText(title, { exact: true }).click();
  await expect(text).toHaveValue("Thank you, {{name}}!");
  await form.getByRole("button", { name: "Back to standard" }).click();
  await expect(text).toHaveValue(standard);
});

test("history never calls a message delivered without proof, and failed ones can be sent again", async ({ page }) => {
  const base = { channel: "EMAIL", recipient: "asha@example.com", reference: "ZB-TEST2345", isLogged: false, attempts: 1, error: null, text: "Hello Asha", at: "2026-12-25T10:00:00.000Z" };
  const notifications = [
    { ...base, id: "1", title: "First", status: "SENT" },
    { ...base, id: "2", title: "Second", status: "SENT", isLogged: true },
    { ...base, id: "3", title: "Third", status: "FAILED", error: "No such mailbox" },
  ];
  await page.route("**/api/v1/admin/notifications?*", (route) => route.fulfill({ json: { page: 1, pageSize: 25, total: 3, notifications } }));
  await page.route("**/api/v1/admin/notifications/3/retry", (route) => {
    notifications[2] = { ...notifications[2]!, status: "QUEUED", error: null };
    return route.fulfill({ json: notifications[2] });
  });
  await page.goto("/admin/messages");
  await staffSignIn(page);
  await expect(page.getByText("Sent, not yet confirmed").last()).toBeVisible();
  await expect(page.getByText("Development only: not sent to anyone")).toBeVisible();
  await expect(page.getByText("No such mailbox")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: /^Send again/ }).click();
  await expect(page.getByText("No such mailbox")).toBeHidden();
});
