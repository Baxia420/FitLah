import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MockAIProvider } from "@/server/ai/mock-provider";
import { AIServiceError, type AIProvider } from "@/server/ai/provider";
import { hashPassword } from "@/server/auth/password";
import type { AuthenticatedUser } from "@/server/auth/session";
import { createIsolatedTestDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { processAssistantMessage } from "@/server/domain/assistant-service";
import { createMealRecord, listDailyMeals } from "@/server/domain/meals-service";

describe("assistant pipeline deterministic rules & failure recovery", () => {
  let handle: Awaited<ReturnType<typeof createIsolatedTestDb>>;
  let user: AuthenticatedUser;
  const mockProvider = new MockAIProvider();

  beforeAll(async () => {
    handle = await createIsolatedTestDb();
    const [row] = await handle.db
      .insert(users)
      .values({
        email: "assistant-tester@fitlah.local",
        displayName: "Aiman",
        passwordHash: hashPassword("TestPass123!"),
        timezone: "Asia/Kuala_Lumpur",
      })
      .returning();

    user = {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      timezone: row.timezone,
      dailyCalorieGoal: row.dailyCalorieGoal,
      dailyProteinGoalG: row.dailyProteinGoalG,
      dailyCarbsGoalG: row.dailyCarbsGoalG,
      dailyFatGoalG: row.dailyFatGoalG,
      isDemo: row.isDemo,
    };
  });

  afterAll(async () => {
    await handle.close();
  });

  it("auto-logs a clear own meal once, handles 'for breakfast', and deduplicates repeated delivery", async () => {
    const fixedNow = new Date("2026-12-01T01:00:00Z"); // 09:00 MYT on 2026-12-01

    const first = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "I had nasi lemak with fried chicken for breakfast",
      clientMessageId: "client-msg-1",
      now: fixedNow,
    });

    expect(first.status).toBe("saved");
    expect(first.deduplicated).toBe(false);
    expect(first.meal).not.toBeNull();
    expect(first.meal?.mealDate).toBe("2026-12-01");
    expect(first.meal?.mealType).toBe("breakfast");

    // Repeated delivery with the same clientMessageId MUST deduplicate without writing again
    const duplicate = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "I had nasi lemak with fried chicken for breakfast",
      clientMessageId: "client-msg-1",
      now: new Date(fixedNow.getTime() + 5000),
    });

    expect(duplicate.deduplicated).toBe(true);
    expect(duplicate.status).toBe("saved");

    const summary = await listDailyMeals(handle.db, user.id, "2026-12-01");
    expect(summary.meals).toHaveLength(1);
  });

  it("merges follow-up detail within the 5-minute window and corrects recent meals in place", async () => {
    const t0 = new Date("2026-12-01T01:02:00Z"); // 2 minutes after previous meal -> inside 5m merge window
    const before = await listDailyMeals(handle.db, user.id, "2026-12-01");
    const originalCalories = before.meals[0].calories;

    const merged = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "with extra sambal",
      clientMessageId: "client-msg-2",
      now: t0,
    });

    expect(merged.status).toBe("saved");
    expect(merged.meal?.id).toBe(before.meals[0].id);
    expect(merged.meal?.calories).toBeGreaterThan(originalCalories);

    // Later explicit correction updates existing record in place
    const corrected = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "Actually change calories to 620",
      clientMessageId: "client-msg-3",
      now: new Date("2026-12-01T01:20:00Z"),
    });

    expect(corrected.status).toBe("saved");
    expect(corrected.meal?.id).toBe(before.meals[0].id);
    expect(corrected.meal?.calories).toBe(620);

    const after = await listDailyMeals(handle.db, user.id, "2026-12-01");
    expect(after.meals).toHaveLength(1);
  });

  it("logs explicitly repeated meal as a new record and respects 'for yesterday'", async () => {
    const t = new Date("2026-12-01T05:00:00Z");

    const repeat = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "I had another roti canai for lunch",
      clientMessageId: "client-msg-4",
      now: t,
    });
    expect(repeat.status).toBe("saved");

    const yesterday = await processAssistantMessage({
      db: handle.db,
      user,
      provider: mockProvider,
      text: "Log chicken rice for yesterday",
      clientMessageId: "client-msg-5",
      now: t,
    });
    expect(yesterday.status).toBe("saved");
    expect(yesterday.meal?.mealDate).toBe("2026-11-30");

    const dec1 = await listDailyMeals(handle.db, user.id, "2026-12-01");
    const nov30 = await listDailyMeals(handle.db, user.id, "2026-11-30");
    expect(dec1.meals).toHaveLength(2);
    expect(nov30.meals).toHaveLength(1);
  });

  it("never silently logs on questions, future plans, chatter, ambiguous recipient, or ambiguous date", async () => {
    const before = await listDailyMeals(handle.db, user.id, "2026-12-01");
    const t = new Date("2026-12-01T06:00:00Z");

    const nonLoggingCases = [
      { text: "How many calories in laksa?", expectedStatus: "answered" },
      { text: "How much have I eaten today?", expectedStatus: "answered" },
      { text: "I'm thinking of eating char kuey teow later", expectedStatus: "answered" },
      { text: "hello", expectedStatus: "answered" },
      { text: "Log nasi lemak for Sarah", expectedStatus: "needs_clarification" },
      { text: "I had nasi lemak the other day", expectedStatus: "needs_clarification" },
    ];

    for (let i = 0; i < nonLoggingCases.length; i++) {
      const c = nonLoggingCases[i];
      const res = await processAssistantMessage({
        db: handle.db,
        user,
        provider: mockProvider,
        text: c.text,
        clientMessageId: `non-log-${i}`,
        now: new Date(t.getTime() + i * 1000),
      });
      expect(res.status, `Unexpected status for "${c.text}"`).toBe(c.expectedStatus);
      expect(res.meal).toBeNull();
    }

    const after = await listDailyMeals(handle.db, user.id, "2026-12-01");
    expect(after.meals).toHaveLength(before.meals.length);
  });

  it("handles AI timeout/rate-limit cleanly without false saved receipt and leaves manual logging working", async () => {
    const failingProvider: AIProvider = {
      name: "ilmu",
      modelLabel: "ILMU (failing test double)",
      interpretMealMessage: vi
        .fn()
        .mockRejectedValue(new AIServiceError("TIMEOUT", "Timed out", true)),
    };

    const before = await listDailyMeals(handle.db, user.id, "2026-12-01");

    const failed = await processAssistantMessage({
      db: handle.db,
      user,
      provider: failingProvider,
      text: "I had mee goreng for dinner",
      clientMessageId: "fail-msg-1",
      now: new Date("2026-12-01T12:00:00Z"),
    });

    expect(failed.status).toBe("failed");
    expect(failed.meal).toBeNull();
    expect(failed.correlationId).toBeTruthy();

    // No phantom meal written on failure
    const afterFailure = await listDailyMeals(handle.db, user.id, "2026-12-01");
    expect(afterFailure.meals).toHaveLength(before.meals.length);

    // Manual meal logging remains 100% functional independently of AI
    const manualMeal = await createMealRecord(handle.db, {
      userId: user.id,
      timezone: user.timezone,
      title: "Manual Fallback Whey Shake",
      mealType: "snack",
      mealDate: "2026-12-01",
      calories: 130,
      proteinG: 25,
      carbsG: 3,
      fatG: 2,
      source: "manual",
      confidence: "user_exact",
    });

    expect(manualMeal.id).toBeTruthy();
    const afterManual = await listDailyMeals(handle.db, user.id, "2026-12-01");
    expect(afterManual.meals).toHaveLength(before.meals.length + 1);
  });
});
