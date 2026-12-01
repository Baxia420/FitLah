import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MockAIProvider } from "@/server/ai/mock-provider";
import type { AIProvider } from "@/server/ai/provider";
import { ensureDemoUser } from "@/server/auth/demo";
import { hashPassword } from "@/server/auth/password";
import type { AuthenticatedUser } from "@/server/auth/session";
import { createIsolatedTestDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { processAssistantMessage } from "@/server/domain/assistant-service";
import {
  listDailyMeals,
  updateMealRecordForActor,
} from "@/server/domain/meals-service";
import {
  acceptPartnerInvite,
  assertCanAccessUserMeals,
  AuthorizationError,
  createPartnerInvite,
  listPartnerState,
  revokePartnerPermission,
  updatePartnerPermission,
} from "@/server/domain/partner-service";
import { createSharedMeal } from "@/server/domain/shared-meal-service";

function toAuthUser(row: typeof users.$inferSelect): AuthenticatedUser {
  return {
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
}

describe("partner linking, granular permissions, shared meals, attribution & app-wide AI limits", () => {
  let handle: Awaited<ReturnType<typeof createIsolatedTestDb>>;
  let alice: AuthenticatedUser;
  let bob: AuthenticatedUser;
  let charlie: AuthenticatedUser;
  let judgeDemo: AuthenticatedUser;
  const mockProvider = new MockAIProvider();

  beforeAll(async () => {
    handle = await createIsolatedTestDb();

    const [aliceRow] = await handle.db
      .insert(users)
      .values({
        email: "alice-partner@fitlah.local",
        displayName: "Alice",
        passwordHash: hashPassword("AlicePass123!"),
      })
      .returning();
    const [bobRow] = await handle.db
      .insert(users)
      .values({
        email: "bob-partner@fitlah.local",
        displayName: "Bob",
        passwordHash: hashPassword("BobPass123!"),
      })
      .returning();
    const [charlieRow] = await handle.db
      .insert(users)
      .values({
        email: "charlie-unlinked@fitlah.local",
        displayName: "Charlie",
        passwordHash: hashPassword("CharliePass123!"),
      })
      .returning();

    alice = toAuthUser(aliceRow);
    bob = toAuthUser(bobRow);
    charlie = toAuthUser(charlieRow);
    judgeDemo = await ensureDemoUser(handle.db);
  });

  afterAll(async () => {
    await handle.close();
  });

  it("enforces invite rules and isolates Judge Demo from partner linking", async () => {
    await expect(
      createPartnerInvite(handle.db, judgeDemo, {}),
    ).rejects.toBeInstanceOf(AuthorizationError);

    const invite = await createPartnerInvite(handle.db, alice, {
      inviteeEmail: bob.email,
      canViewMeals: true,
      canLogMeals: true,
      canEditMeals: false,
    });

    // Self-acceptance and wrong-email acceptance are denied
    await expect(
      acceptPartnerInvite(handle.db, alice, { inviteCode: invite.inviteCode }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      acceptPartnerInvite(handle.db, charlie, { inviteCode: invite.inviteCode }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      acceptPartnerInvite(handle.db, judgeDemo, { inviteCode: invite.inviteCode }),
    ).rejects.toBeInstanceOf(AuthorizationError);

    // Bob accepts cleanly
    const accepted = await acceptPartnerInvite(handle.db, bob, {
      inviteCode: invite.inviteCode,
      grantReciprocal: true,
    });
    expect(accepted.inviterUserId).toBe(alice.id);

    // Unlinked Charlie and Judge Demo are still denied access to Alice and Bob
    await expect(
      assertCanAccessUserMeals(handle.db, charlie.id, alice.id, "view"),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      assertCanAccessUserMeals(handle.db, judgeDemo.id, bob.id, "view"),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("splits one shared meal into two distinct attributed portions and supports unified assistant sharing", async () => {
    const shared = await createSharedMeal(handle.db, {
      actorUserId: alice.id,
      actorTimezone: alice.timezone,
      partnerUserId: bob.id,
      title: "Nasi Lemak Platter",
      mealType: "lunch",
      mealDate: "2026-12-01",
      totalCalories: 840,
      totalProteinG: 40,
      totalCarbsG: 90,
      totalFatG: 32,
      actorPortionRatio: 0.6,
      source: "assistant_photo",
      confidence: "medium",
      photoCount: 1,
    });

    expect(shared.actorMeal.calories).toBe(504);
    expect(shared.actorMeal.portionRatio).toBe(0.6);
    expect(shared.partnerMeal.calories).toBe(336);
    expect(shared.partnerMeal.portionRatio).toBe(0.4);
    expect(shared.actorMeal.sharedMealGroupId).toBe(shared.partnerMeal.sharedMealGroupId);
    expect(shared.partnerMeal.loggedByUserId).toBe(alice.id);
    expect(shared.partnerMeal.loggedByName).toBe("Alice");

    // Unified assistant resolves linked partner Bob for shared meal split
    const assistantShared = await processAssistantMessage({
      db: handle.db,
      user: alice,
      provider: mockProvider,
      text: "Shared chicken rice with Bob 60/40",
      clientMessageId: "shared-assistant-1",
      now: new Date("2026-12-01T05:00:00Z"),
    });
    expect(assistantShared.status).toBe("saved");
    expect(assistantShared.meal?.sharedMealGroupId).toBeTruthy();

    const bobMeals = await listDailyMeals(handle.db, bob.id, "2026-12-01");
    expect(bobMeals.meals).toHaveLength(2);
    expect(bobMeals.meals[0].loggedByName).toBe("Alice");
  });

  it("enforces granular edit permissions, attribution, and immediate revocation", async () => {
    const bobMeals = await listDailyMeals(handle.db, bob.id, "2026-12-01");
    const targetMeal = bobMeals.meals[0];

    // Invite had canEditMeals: false, so Alice cannot edit Bob's meal yet
    await expect(
      updateMealRecordForActor(handle.db, alice.id, targetMeal.id, { calories: 300 }),
    ).rejects.toBeInstanceOf(AuthorizationError);

    // Bob enables canEditMeals for Alice
    const bobState = await listPartnerState(handle.db, bob.id);
    const aliceGrant = bobState.grantedByMe.find((g) => g.partnerUserId === alice.id)!;
    await updatePartnerPermission(handle.db, bob.id, aliceGrant.permissionId, {
      canEditMeals: true,
    });

    // Now Alice can edit Bob's meal with accurate modification attribution
    const edited = await updateMealRecordForActor(handle.db, alice.id, targetMeal.id, {
      calories: 310,
    });
    expect(edited?.calories).toBe(310);
    expect(edited?.modifiedByUserId).toBe(alice.id);
    expect(edited?.modifiedByName).toBe("Alice");

    // Bob revokes Alice's permission -> immediate denial across view, log, edit, and assistant
    await revokePartnerPermission(handle.db, bob.id, aliceGrant.permissionId);

    await expect(
      assertCanAccessUserMeals(handle.db, alice.id, bob.id, "view"),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      createSharedMeal(handle.db, {
        actorUserId: alice.id,
        actorTimezone: alice.timezone,
        partnerUserId: bob.id,
        title: "Unauthorized Shared Meal",
        totalCalories: 500,
        totalProteinG: 20,
        totalCarbsG: 50,
        totalFatG: 15,
        actorPortionRatio: 0.5,
        source: "manual",
        confidence: "user_exact",
      }),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("enforces app-wide daily budget and per-minute rate limits to protect ILMU credits", async () => {
    const spyProvider: AIProvider = {
      name: "ilmu",
      modelLabel: "ILMU (spy)",
      interpretMealMessage: vi.fn().mockResolvedValue({
        interpretation: {
          intent: "question",
          replyText: "Roti canai is ~320 kcal.",
        },
        modelId: "ilmu-mini-v3.3",
        operation: "text",
        usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
        latencyMs: 50,
      }),
    };

    const t = new Date("2026-12-02T04:00:00Z");

    // 1. Per-minute sliding rate limit blocks rapid burst on 2nd call when limit is 1/min
    const first = await processAssistantMessage({
      db: handle.db,
      user: judgeDemo,
      provider: spyProvider,
      text: "How many calories in roti canai?",
      clientMessageId: "rate-1",
      budgetOverrides: { userRateLimitPerMinute: 1 },
      now: t,
    });
    expect(first.status).toBe("answered");

    const burst = await processAssistantMessage({
      db: handle.db,
      user: judgeDemo,
      provider: spyProvider,
      text: "How many calories in laksa?",
      clientMessageId: "rate-2",
      budgetOverrides: { userRateLimitPerMinute: 1 },
      now: new Date(t.getTime() + 5_000),
    });
    expect(burst.status).toBe("failed");
    expect(burst.assistantMessage.metadata?.errorCode).toBe("RATE_LIMITED");

    // 2. App-wide daily cap blocks another user (Charlie) once global cap is reached
    const appBlocked = await processAssistantMessage({
      db: handle.db,
      user: charlie,
      provider: spyProvider,
      text: "How many calories in mee goreng?",
      clientMessageId: "app-cap-1",
      budgetOverrides: { appRequestLimit: 1 },
      now: new Date(t.getTime() + 120_000),
    });
    expect(appBlocked.status).toBe("failed");
    expect(appBlocked.assistantMessage.metadata?.errorCode).toBe("BUDGET_EXCEEDED");
    expect(spyProvider.interpretMealMessage).toHaveBeenCalledTimes(1);
  });
});
