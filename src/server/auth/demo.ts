import { and, eq } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { meals, users } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { formatDateInTimezone } from "@/server/time";
import { hashPassword } from "./password";
import type { AuthenticatedUser } from "./session";

/**
 * Idempotently provisions an isolated Judge Demo user with synthetic Malaysian meal records.
 * Strictly isolated from any personal or partner accounts.
 */
export async function ensureDemoUser(db: FitLahDb): Promise<AuthenticatedUser> {
  const env = getEnv();
  const demoEmail = env.DEMO_USER_EMAIL.toLowerCase().trim();

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, demoEmail))
    .limit(1);

  let user = existing[0];

  if (!user) {
    const [inserted] = await db
      .insert(users)
      .values({
        email: demoEmail,
        displayName: "Judge Demo",
        passwordHash: hashPassword(env.DEMO_USER_PASSWORD),
        timezone: env.APP_TIMEZONE,
        dailyCalorieGoal: 2000,
        dailyProteinGoalG: 120,
        dailyCarbsGoalG: 220,
        dailyFatGoalG: 65,
        isDemo: true,
      })
      .returning();
    user = inserted;
  }

  const today = formatDateInTimezone(new Date(), user.timezone);
  // Seed synthetic meals for TODAY if none exist for today (idempotent, so the
  // demo dashboard is never empty on later visits/days).
  const existingMealsToday = await db
    .select({ id: meals.id })
    .from(meals)
    .where(and(eq(meals.userId, user.id), eq(meals.mealDate, today)))
    .limit(1);

  if (existingMealsToday.length === 0) {
    await db.insert(meals).values([
      {
        userId: user.id,
        loggedByUserId: user.id,
        mealDate: today,
        mealType: "breakfast",
        title: "Nasi Lemak with Half Rice & Boiled Egg",
        notes: "Synthetic demo breakfast entry",
        calories: 460,
        proteinG: 19,
        carbsG: 54,
        fatG: 18,
        source: "assistant_text",
        confidence: "medium",
        itemsJson: [
          {
            name: "Nasi lemak (half rice, sambal, anchovies)",
            portion: "0.5 plate",
            calories: 380,
            proteinG: 13,
            carbsG: 53,
            fatG: 13,
          },
          {
            name: "Boiled egg",
            portion: "1 large",
            calories: 80,
            proteinG: 6,
            carbsG: 1,
            fatG: 5,
          },
        ],
      },
      {
        userId: user.id,
        loggedByUserId: user.id,
        mealDate: today,
        mealType: "lunch",
        title: "Steamed Chicken Rice (Breast) & Pak Choy",
        notes: "Synthetic demo lunch entry",
        calories: 590,
        proteinG: 42,
        carbsG: 68,
        fatG: 16,
        source: "manual",
        confidence: "user_exact",
        itemsJson: [
          {
            name: "Steamed chicken breast",
            portion: "150g",
            calories: 250,
            proteinG: 38,
            carbsG: 0,
            fatG: 9,
          },
          {
            name: "Flavored chicken rice",
            portion: "1 bowl",
            calories: 290,
            proteinG: 4,
            carbsG: 60,
            fatG: 5,
          },
          {
            name: "Blanched pak choy",
            portion: "1 side",
            calories: 50,
            proteinG: 2,
            carbsG: 8,
            fatG: 2,
          },
        ],
      },
    ]);
  }

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    dailyCalorieGoal: user.dailyCalorieGoal,
    dailyProteinGoalG: user.dailyProteinGoalG,
    dailyCarbsGoalG: user.dailyCarbsGoalG,
    dailyFatGoalG: user.dailyFatGoalG,
    isDemo: user.isDemo,
  };
}
