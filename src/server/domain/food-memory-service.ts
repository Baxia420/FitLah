import { and, desc, eq } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { foodMemory, type MealItemRecord } from "@/server/db/schema";

export interface FoodMemoryHint {
  canonicalName: string;
  displayName: string;
  defaultMealType: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  useCount: number;
}

export function normalizeFoodKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export async function upsertFoodMemory(
  db: FitLahDb,
  params: {
    userId: string;
    title: string;
    mealType: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    items?: MealItemRecord[];
    now?: Date;
  },
): Promise<void> {
  const canonicalName = normalizeFoodKey(params.title);
  if (!canonicalName || canonicalName.length < 2) {
    return;
  }

  const now = params.now ?? new Date();
  const existing = await db
    .select()
    .from(foodMemory)
    .where(
      and(
        eq(foodMemory.userId, params.userId),
        eq(foodMemory.canonicalName, canonicalName),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(foodMemory)
      .set({
        displayName: params.title.slice(0, 160),
        defaultMealType: params.mealType,
        calories: Math.max(0, Math.round(params.calories)),
        proteinG: Math.max(0, Math.round(params.proteinG * 10) / 10),
        carbsG: Math.max(0, Math.round(params.carbsG * 10) / 10),
        fatG: Math.max(0, Math.round(params.fatG * 10) / 10),
        itemsJson: params.items ?? existing[0].itemsJson,
        useCount: existing[0].useCount + 1,
        lastUsedAt: now,
        updatedAt: now,
      })
      .where(eq(foodMemory.id, existing[0].id));
    return;
  }

  await db.insert(foodMemory).values({
    userId: params.userId,
    canonicalName,
    displayName: params.title.slice(0, 160),
    defaultMealType: params.mealType,
    calories: Math.max(0, Math.round(params.calories)),
    proteinG: Math.max(0, Math.round(params.proteinG * 10) / 10),
    carbsG: Math.max(0, Math.round(params.carbsG * 10) / 10),
    fatG: Math.max(0, Math.round(params.fatG * 10) / 10),
    itemsJson: params.items ?? [],
    useCount: 1,
    lastUsedAt: now,
    updatedAt: now,
  });
}

export async function listTopFoodMemory(
  db: FitLahDb,
  userId: string,
  limit = 8,
): Promise<FoodMemoryHint[]> {
  const rows = await db
    .select()
    .from(foodMemory)
    .where(eq(foodMemory.userId, userId))
    .orderBy(desc(foodMemory.useCount), desc(foodMemory.lastUsedAt))
    .limit(limit);

  return rows.map((r) => ({
    canonicalName: r.canonicalName,
    displayName: r.displayName,
    defaultMealType: r.defaultMealType,
    calories: r.calories,
    proteinG: Math.round(r.proteinG * 10) / 10,
    carbsG: Math.round(r.carbsG * 10) / 10,
    fatG: Math.round(r.fatG * 10) / 10,
    useCount: r.useCount,
  }));
}
