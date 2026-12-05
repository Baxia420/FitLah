import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  // Full-edition E2E only: competition.spec.ts runs under its own config
  // (playwright.config.competition.ts) with FITLAH_EDITION=competition.
  testMatch: "smoke.spec.ts",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3100",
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
        command: "pnpm exec next start -H 127.0.0.1 -p 3100",
        url: "http://127.0.0.1:3100/api/health",
        reuseExistingServer: false,
        timeout: 60_000,
        env: {
          NODE_ENV: "production",
          DATABASE_URL: "pglite://./.data/fitlah-e2e-pglite",
          AI_PROVIDER: "mock",
          ENABLE_DEMO_ACCOUNT: "true",
          SESSION_SECRET: "e2e-test-session-secret-at-least-32-characters",
          APP_TIMEZONE: "Asia/Kuala_Lumpur",
        },
      },
});
