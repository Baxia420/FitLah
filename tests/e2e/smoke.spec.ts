import { expect, test } from "@playwright/test";

test.describe("FitLah mobile PWA vertical slice smoke", () => {
  test("health, manifest, demo login, AI logging/correction, question guard, manual log, and logout", async ({
    page,
    request,
  }) => {
    // 1. Health & PWA manifest endpoints
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);

    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBe(true);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.short_name).toBe("FitLah");

    // 2. Open app on mobile viewport and sign in with Judge Demo Account
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "FitLah" })).toBeVisible();
    await page.getByRole("button", { name: /Try Judge Demo Account/i }).click();

    await expect(page.getByTestId("daily-calories")).toBeVisible();
    const initialCalories = Number(await page.getByTestId("daily-calories").textContent());
    expect(initialCalories).toBeGreaterThan(0);

    // 3. Switch to Assistant tab on mobile and log a meal
    await page.getByRole("button", { name: "Assistant" }).click();
    const assistant = page.getByRole("region", { name: "FitLah Assistant" });
    const input = assistant.getByLabel("Message FitLah Assistant");
    await input.fill("I had roti canai and teh tarik for breakfast");
    await assistant.getByRole("button", { name: "Send message" }).click();

    await expect(assistant.getByText(/Roti Canai/i).first()).toBeVisible();
    await expect(assistant.getByText("Saved").first()).toBeVisible();

    const afterAiCalories = Number(await page.getByTestId("daily-calories").textContent());
    expect(afterAiCalories).toBeGreaterThan(initialCalories);

    // 4. Correct the meal in place via Assistant
    await input.fill("Actually change calories to 400");
    await assistant.getByRole("button", { name: "Send message" }).click();
    await expect(assistant.getByText(/400 kcal/i).first()).toBeVisible();

    const afterCorrectionCalories = Number(await page.getByTestId("daily-calories").textContent());
    expect(afterCorrectionCalories).toBe(initialCalories + 400);

    // 5. Question must NOT silently log a meal
    await input.fill("How many calories in laksa?");
    await assistant.getByRole("button", { name: "Send message" }).click();
    await expect(assistant.getByText(/Not logged/i).first()).toBeVisible();

    const afterQuestionCalories = Number(await page.getByTestId("daily-calories").textContent());
    expect(afterQuestionCalories).toBe(afterCorrectionCalories);

    // 6. Switch to Manual Log tab and save a manual meal
    await page.getByRole("button", { name: "Manual Log" }).click();
    await page.getByLabel("Meal name").fill("Post-workout Protein Shake");
    await page.getByLabel("Calories (kcal)").fill("140");
    await page.getByLabel("Protein (g)").fill("25");
    await page.getByRole("button", { name: /Log meal for/i }).click();

    await expect(page.getByText(/Saved "Post-workout Protein Shake"/i)).toBeVisible();

    // 7. Return to Today tab and verify manual meal appears
    await page.getByRole("button", { name: "Today" }).click();
    await expect(
      page.getByRole("heading", { name: "Post-workout Protein Shake" }),
    ).toBeVisible();
    const finalCalories = Number(await page.getByTestId("daily-calories").textContent());
    expect(finalCalories).toBe(afterCorrectionCalories + 140);

    // 8. Sign out returns to auth screen
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("button", { name: /Try Judge Demo Account/i })).toBeVisible();
  });
});
