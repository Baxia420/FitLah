import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { FitLahDb } from "@/server/db/client";
import { meals, type MealItemRecord } from "@/server/db/schema";
import {
  formatDateInTimezone,
  inferMealTypeForInstant,
  isValidCalendarDate,
} from "@/server/time";

export const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);
export type MealType = z.infer<typeof mealTypeSchema>;

export const mealItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  portion: z.string().trim().min(1).max(80).default("1 serving"),
  calories: z.number().int().min(0).max(10000),
  proteinG: z.number().min(0).max(500).default(0),
  carbsG: z.number().min(0).max(1000).default(0),
  fatG: z.number().min(0).max(500).default(0),
});

export const createManualMealSchema = z.object({
  title: z.string().trim().min(1, "Meal name is required").max(160),
  mealType: mealTypeSchema.optional(),
  mealDate: z.string().optional(),
  calories: z.coerce.number().int().min(0).max(15000),
  proteinG: z.coerce.number().min(0).max(600).default(0),
  carbsG: z.coerce.number().min(0).max(1500).default(0),
  fatG: z.coerce.number().min(0).max(600).default(0),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z.array(mealItemSchema).max(20).optional(),
});

export const updateMealSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  mealType: mealTypeSchema.optional(),
  mealDate: z.string().optional(),
  calories: z.coerce.number().int().min(0).max(15000).optional(),
  proteinG: z.coerce.number().min(0).max(600).optional(),
  carbsG: z.coerce.number().min(0).max(1500).optional(),
  fatG: z.coerce.number().min(0).max(600).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z.array(mealItemSchema).max(20).optional(),
});

export interface MealDto {
  id: string;
  userId: string;
  loggedByUserId: string;
  mealDate: string;
  mealType: MealType;
  title: string;
  notes: string | null;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: string;
  confidence: string;
  items: MealItemRecord[];
  mergeWindowExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailySummaryDto {
  date: string;
  totals: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    mealCount: number;
  };
  meals: MealDto[];
}

function toMealDto(row: typeof meals.$inferSelect): MealDto {
  return {
    id: row.id,
    userId: row.userId,
    loggedByUserId: row.loggedByUserId,
    mealDate: row.mealDate,
    mealType: mealTypeSchema.catch("snack").parse(row.mealType),
    title: row.title,
    notes: row.notes,
    calories: row.calories,
    proteinG: Math.round(row.proteinG * 10) / 10,
    carbsG: Math.round(row.carbsG * 10) / 10,
    fatG: Math.round(row.fatG * 10) / 10,
    source: row.source,
    confidence: row.confidence,
    items: Array.isArray(row.itemsJson) ? row.itemsJson : [],
    mergeWindowExpiresAt: row.mergeWindowExpiresAt
      ? row.mergeWindowExpiresAt.toISOString()
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDailyMeals(
  db: FitLahDb,
  userId: string,
  date: string,
): Promise<DailySummaryDto> {
  if (!isValidCalendarDate(date)) {
    throw new Error("Invalid calendar date format. Expected YYYY-MM-DD.");
  }

  const rows = await db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, userId), eq(meals.mealDate, date)))
    .orderBy(desc(meals.createdAt));

  const mealDtos = rows.map(toMealDto);
  const totals = mealDtos.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      proteinG: Math.round((acc.proteinG + m.proteinG) * 10) / 10,
      carbsG: Math.round((acc.carbsG + m.carbsG) * 10) / 10,
      fatG: Math.round((acc.fatG + m.fatG) * 10) / 10,
      mealCount: acc.mealCount + 1,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, mealCount: 0 },
  );

  return {
    date,
    totals,
    meals: mealDtos,
  };
}

export async function createMealRecord(
  db: FitLahDb,
  params: {
    userId: string;
    loggedByUserId?: string;
    timezone: string;
    title: string;
    mealType?: MealType;
    mealDate?: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    notes?: string | null;
    source: "manual" | "assistant_text" | "assistant_photo" | "whatsapp";
    confidence: "user_exact" | "high" | "medium" | "low";
    items?: MealItemRecord[];
    mergeWindowMs?: number;
    now?: Date;
  },
): Promise<MealDto> {
  const now = params.now ?? new Date();
  const resolvedDate =
    params.mealDate && isValidCalendarDate(params.mealDate)
      ? params.mealDate
      : formatDateInTimezone(now, params.timezone);
  const resolvedMealType =
    params.mealType ?? inferMealTypeForInstant(now, params.timezone);
  const mergeWindowExpiresAt =
    params.mergeWindowMs && params.mergeWindowMs > 0
      ? new Date(now.getTime() + params.mergeWindowMs)
      : null;

  const [inserted] = await db
    .insert(meals)
    .values({
      userId: params.userId,
      loggedByUserId: params.loggedByUserId ?? params.userId,
      mealDate: resolvedDate,
      mealType: resolvedMealType,
      title: params.title,
      notes: params.notes ?? null,
      calories: Math.max(0, Math.round(params.calories)),
      proteinG: Math.max(0, Math.round(params.proteinG * 10) / 10),
      carbsG: Math.max(0, Math.round(params.carbsG * 10) / 10),
      fatG: Math.max(0, Math.round(params.fatG * 10) / 10),
      source: params.source,
      confidence: params.confidence,
      itemsJson: params.items ?? [],
      mergeWindowExpiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return toMealDto(inserted);
}

export async function updateMealRecord(
  db: FitLahDb,
  userId: string,
  mealId: string,
  patch: z.infer<typeof updateMealSchema> & { confidence?: string },
  now = new Date(),
): Promise<MealDto | null> {
  if (patch.mealDate !== undefined && !isValidCalendarDate(patch.mealDate)) {
    throw new Error("Invalid calendar date format. Expected YYYY-MM-DD.");
  }

  const updateValues: Partial<typeof meals.$inferInsert> = {
    updatedAt: now,
  };
  if (patch.title !== undefined) updateValues.title = patch.title;
  if (patch.mealType !== undefined) updateValues.mealType = patch.mealType;
  if (patch.mealDate !== undefined) updateValues.mealDate = patch.mealDate;
  if (patch.calories !== undefined) updateValues.calories = Math.max(0, Math.round(patch.calories));
  if (patch.proteinG !== undefined) updateValues.proteinG = Math.max(0, Math.round(patch.proteinG * 10) / 10);
  if (patch.carbsG !== undefined) updateValues.carbsG = Math.max(0, Math.round(patch.carbsG * 10) / 10);
  if (patch.fatG !== undefined) updateValues.fatG = Math.max(0, Math.round(patch.fatG * 10) / 10);
  if (patch.notes !== undefined) updateValues.notes = patch.notes;
  if (patch.items !== undefined) updateValues.itemsJson = patch.items;
  if (patch.confidence !== undefined) updateValues.confidence = patch.confidence;

  const [updated] = await db
    .update(meals)
    .set(updateValues)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .returning();

  return updated ? toMealDto(updated) : null;
}

export async function deleteMealRecord(
  db: FitLahDb,
  userId: string,
  mealId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(meals)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .returning();

  return deleted.length > 0;
}

export async function getMostRecentMeal(
  db: FitLahDb,
  userId: string,
): Promise<MealDto | null> {
  const rows = await db
    .select()
    .from(meals)
    .where(eq(meals.userId, userId))
    .orderBy(desc(meals.createdAt))
    .limit(1);

  return rows[0] ? toMealDto(rows[0]) : null;
}
