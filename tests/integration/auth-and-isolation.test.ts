import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureDemoUser } from "@/server/auth/demo";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  createSession,
  getUserBySessionToken,
  revokeSessionToken,
} from "@/server/auth/session";
import { createIsolatedTestDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import {
  createMealRecord,
  deleteMealRecord,
  listDailyMeals,
  updateMealRecord,
} from "@/server/domain/meals-service";

describe("auth, sessions, and private account isolation", () => {
  let handle: Awaited<ReturnType<typeof createIsolatedTestDb>>;

  beforeAll(async () => {
    handle = await createIsolatedTestDb();
  });

  afterAll(async () => {
    await handle.close();
  });

  it("hashes passwords with scrypt and rejects invalid passwords", () => {
    const hash = hashPassword("SuperSecret123!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("SuperSecret123!", hash)).toBe(true);
    expect(verifyPassword("WrongPassword!", hash)).toBe(false);
  });

  it("creates, resolves, and revokes database sessions cleanly", async () => {
    const [user] = await handle.db
      .insert(users)
      .values({
        email: "session-test@fitlah.local",
        displayName: "Session Tester",
        passwordHash: hashPassword("Password123!"),
      })
      .returning();

    const session = await createSession(handle.db, user.id);
    const resolved = await getUserBySessionToken(handle.db, session.token);
    expect(resolved?.id).toBe(user.id);

    await revokeSessionToken(handle.db, session.token);
    const afterRevoke = await getUserBySessionToken(handle.db, session.token);
    expect(afterRevoke).toBeNull();
  });

  it("enforces strict per-user isolation including against Judge Demo account", async () => {
    const [alice] = await handle.db
      .insert(users)
      .values({
        email: "alice@fitlah.local",
        displayName: "Alice",
        passwordHash: hashPassword("AlicePass123!"),
      })
      .returning();

    const [bob] = await handle.db
      .insert(users)
      .values({
        email: "bob@fitlah.local",
        displayName: "Bob",
        passwordHash: hashPassword("BobPass123!"),
      })
      .returning();

    const judgeDemo = await ensureDemoUser(handle.db);

    const aliceMeal = await createMealRecord(handle.db, {
      userId: alice.id,
      timezone: "Asia/Kuala_Lumpur",
      title: "Alice Private Nasi Lemak",
      mealType: "breakfast",
      mealDate: "2026-12-01",
      calories: 550,
      proteinG: 20,
      carbsG: 65,
      fatG: 22,
      source: "manual",
      confidence: "user_exact",
    });

    // Bob and Judge Demo cannot see Alice's meal
    const bobSummary = await listDailyMeals(handle.db, bob.id, "2026-12-01");
    expect(bobSummary.meals).toHaveLength(0);

    const judgeSummary = await listDailyMeals(handle.db, judgeDemo.id, "2026-12-01");
    expect(judgeSummary.meals.some((m) => m.id === aliceMeal.id)).toBe(false);

    // Bob cannot update or delete Alice's meal
    const unauthorizedUpdate = await updateMealRecord(handle.db, bob.id, aliceMeal.id, {
      calories: 999,
    });
    expect(unauthorizedUpdate).toBeNull();

    const unauthorizedDelete = await deleteMealRecord(handle.db, bob.id, aliceMeal.id);
    expect(unauthorizedDelete).toBe(false);

    // Alice still owns her untouched meal
    const aliceSummary = await listDailyMeals(handle.db, alice.id, "2026-12-01");
    expect(aliceSummary.meals).toHaveLength(1);
    expect(aliceSummary.meals[0].calories).toBe(550);
  });
});
