import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for the competition edition (privacy-first mode).
 * Boots a separate server with FITLAH_EDITION=competition on port 3101 so it
 * never clashes with the full-edition E2E server on 3100.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "competition.spec.ts",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: process.env.COMPETITION_BASE_URL ?? "http://127.0.0.1:3101",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_SERVER
    ? undefined
    : {
        command: "pnpm exec next start -H 127.0.0.1 -p 3101",
        url: "http://127.0.0.1:3101/api/health",
        reuseExistingServer: false,
        timeout: 60_000,
        env: {
          NODE_ENV: "production",
          FITLAH_EDITION: "competition",
          DATABASE_URL: "pglite://./.data/fitlah-competition-e2e",
          AI_PROVIDER: "mock",
          ENABLE_DEMO_ACCOUNT: "false",
          SESSION_SECRET: "competition-e2e-session-secret-at-least-32-chars",
          APP_TIMEZONE: "Asia/Kuala_Lumpur",
        },
      },
});
