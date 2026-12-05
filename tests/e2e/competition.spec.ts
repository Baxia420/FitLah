import { expect, test } from "@playwright/test";

/**
 * Competition edition E2E: anonymous access, no registration, photo + text
 * estimation, fibre display, portion adjustment, shared split, synthetic
 * dashboard labelling, and server-side blocking of persistence endpoints.
 *
 * Run against a competition-mode server:
 *   FITLAH_EDITION=competition pnpm exec next start -p 3100
 * (playwright.config.competition.ts sets this up automatically)
 */

// Synthetic 1x1 valid PNG buffer (no personal photo)
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("FitLah competition edition (privacy-first)", () => {
  test("anonymous estimator flow with photos, portions, splits, and blocked persistence", async ({
    page,
    request,
  }) => {
    // Health endpoint works
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);

    // Home page renders the anonymous estimator immediately — no login form
    await page.goto("/");
    await expect(page.getByText("FitLah", { exact: true })).toBeVisible();
    await expect(page.getByTestId("privacy-badge")).toBeVisible();
    await expect(page.getByText(/no sign-up/i).first()).toBeVisible();
    await expect(page.getByText(/nothing saved/i).first()).toBeVisible();

    // Synthetic dashboard is clearly labelled
    await expect(page.getByTestId("synthetic-badge")).toBeVisible();
    await expect(page.getByText("Example Day")).toBeVisible();

    // Persistence endpoints are server-side blocked (403), not just hidden
    const mealsRes = await request.post("/api/meals", {
      data: { title: "Test", calories: 100 },
    });
    expect(mealsRes.status()).toBe(403);

    const registerRes = await request.post("/api/auth/register", {
      data: { email: "someone@example.com", displayName: "X", password: "password123" },
    });
    expect(registerRes.status()).toBe(403);

    const assistantRes = await request.post("/api/assistant/messages", {
      data: { text: "hello" },
    });
    expect(assistantRes.status()).toBe(403);

    // Estimate by text (mock provider in E2E)
    const estimator = page.getByRole("region", { name: "Food Estimator" });
    const input = estimator.getByLabel("Describe a meal");
    await input.fill("nasi lemak with fried chicken");
    await estimator.getByRole("button", { name: "Send message" }).click();

    await expect(estimator.getByText(/Nasi Lemak/i).first()).toBeVisible();
    await expect(estimator.getByText(/fibre/i).first()).toBeVisible();

    // Estimate card appears with all five macros
    await expect(page.getByTestId("estimate-calories")).toBeVisible();
    await expect(page.getByTestId("estimate-confidence")).toBeVisible();
    await expect(page.getByText(/Fibre/).first()).toBeVisible();

    // Conversational correction
    await input.fill("actually change calories to 500");
    await estimator.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByTestId("estimate-calories")).toHaveText("500");

    // Portion adjustment
    await page.getByRole("button", { name: "Half portion" }).click();
    const halved = await page.getByTestId("estimate-calories").textContent();
    expect(Number(halved)).toBe(250);

    // Shared meal split
    await page.getByRole("button", { name: /Split as a shared meal/i }).click();
    await expect(page.getByTestId("shared-split")).toBeVisible();
    const firstKcal = Number(
      (await page.getByTestId("split-portion-You").textContent())?.match(/(\d+)/)?.[1] ?? "0",
    );
    expect(firstKcal).toBeGreaterThan(0);

    // Photo upload path
    await page.locator("#meal-photo-input").setInputFiles({
      name: "lunch-plate.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUFFER,
    });
    await estimator.getByRole("button", { name: "Send message" }).click();
    await expect(estimator.getByText(/photo/i).last()).toBeVisible();

    // No session cookie is set for the anonymous user
    const cookies = await page.context().cookies();
    const sessionCookies = cookies.filter((c) => c.name.toLowerCase().includes("session"));
    expect(sessionCookies).toHaveLength(0);
  });
});
