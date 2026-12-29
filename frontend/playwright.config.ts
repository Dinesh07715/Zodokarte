import { defineConfig, devices } from "@playwright/test";

const WEBSITE_SETTINGS = "website-settings.spec.ts";

/** Runs against a production build. Needs the API running with seeded data: see the root README. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] }, testIgnore: WEBSITE_SETTINGS },
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: WEBSITE_SETTINGS },
    // One after the other, and only once nobody else is looking at the same pages.
    { name: "settings-phone", use: { ...devices["Pixel 7"] }, testMatch: WEBSITE_SETTINGS, dependencies: ["phone", "desktop"] },
    { name: "settings-desktop", use: { ...devices["Desktop Chrome"] }, testMatch: WEBSITE_SETTINGS, dependencies: ["settings-phone"] },
  ],
  webServer: { command: "npm run start", url: "http://localhost:3000", reuseExistingServer: !process.env.CI },
});
