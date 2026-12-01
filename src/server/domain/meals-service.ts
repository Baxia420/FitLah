import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { FitLahDb } from "@/server/db/client";
import { meals, users, type MealItemRecord } from "@/server/db/schema";
import { upsertFoodMemory } from "@/server/domain/food-memory-service";
import { assertCanAccessUserMeals } from "@/server/domain/partner-service";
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
  targetUserId: z.string().uuid().optional(),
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
  uncertaintyNote: z.string().trim().max(240).optional().nullable(),
  photoCount: z.coerce.number().int().min(0).max(20).optional(),
  portionRatio: z.coerce.number().min(0.05).max(5).optional(),
});

export interface MealDto {
  id: string;
  userId: string;
  loggedByUserId: string;
  loggedByName: string | null;
  modifiedByUserId: string | null;
  modifiedByName: string | null;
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
  uncertaintyNote: string | null;
  photoCount: number;
  sharedMealGroupId: string | null;
  portionRatio: number;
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

export function defaultUncertaintyNote(confidence: string): string | null {
  if (confidence === "user_exact") return null;
  if (confidence === "high") return "Estimate (±10%; tap edit to refine)";
  if (confidence === "low")
    return "Rough estimate (±25%+; hidden oils/portions vary — tap edit to refine)";
  return "Estimate (±15–20%; oil & portion size vary)";
}

function toMealDto(
  row: typeof meals.$inferSelect,
  nameMap?: Map<string, string>,
): MealDto {
  return {
    id: row.id,
    userId: row.userId,
    loggedByUserId: row.loggedByUserId,
    loggedByName: nameMap?.get(row.loggedByUserId) ?? null,
    modifiedByUserId: row.modifiedByUserId ?? null,
    modifiedByName: row.modifiedByUserId
      ? (nameMap?.get(row.modifiedByUserId) ?? null)
      : null,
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
    uncertaintyNote: row.uncertaintyNote ?? defaultUncertaintyNote(row.confidence),
    photoCount: row.photoCount ?? 0,
    sharedMealGroupId: row.sharedMealGroupId ?? null,
    portionRatio: Math.round((row.portionRatio ?? 1) * 100) / 100,
    items: Array.isArray(row.itemsJson) ? row.itemsJson : [],
    mergeWindowExpiresAt: row.mergeWindowExpiresAt
      ? row.mergeWindowExpiresAt.toISOString()
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveUserNameMap(
  db: FitLahDb,
  ids: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;

  const rows = await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, uniqueIds));

  for (const r of rows) {
    map.set(r.id, r.displayName);
  }
  return map;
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

  const nameMap = await resolveUserNameMap(
    db,
    rows.flatMap((r) => [r.loggedByUserId, r.modifiedByUserId]),
  );

  const mealDtos = rows.map((r) => toMealDto(r, nameMap));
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
    uncertaintyNote?: string | null;
    photoCount?: number;
    sharedMealGroupId?: string | null;
    portionRatio?: number;
    items?: MealItemRecord[];
    mergeWindowMs?: number;
    now?: Date;
    learnMemory?: boolean;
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
      uncertaintyNote:
        params.uncertaintyNote !== undefined
          ? params.uncertaintyNote
          : defaultUncertaintyNote(params.confidence),
      photoCount: params.photoCount ?? 0,
      sharedMealGroupId: params.sharedMealGroupId ?? null,
      portionRatio: params.portionRatio ?? 1,
      itemsJson: params.items ?? [],
      mergeWindowExpiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const nameMap = await resolveUserNameMap(db, [inserted.loggedByUserId]);
  const dto = toMealDto(inserted, nameMap);

  if (params.learnMemory !== false) {
    await upsertFoodMemory(db, {
      userId: params.userId,
      title: dto.title,
      mealType: dto.mealType,
      calories: dto.calories,
      proteinG: dto.proteinG,
      carbsG: dto.carbsG,
      fatG: dto.fatG,
      items: dto.items,
      now,
    });
  }

  return dto;
}

export async function updateMealRecord(
  db: FitLahDb,
  userId: string,
  mealId: string,
  patch: z.infer<typeof updateMealSchema> & { confidence?: string },
  now = new Date(),
  learnMemory = true,
  modifiedByUserId?: string,
): Promise<MealDto | null> {
  if (patch.mealDate !== undefined && !isValidCalendarDate(patch.mealDate)) {
    throw new Error("Invalid calendar date format. Expected YYYY-MM-DD.");
  }

  const updateValues: Partial<typeof meals.$inferInsert> = {
    updatedAt: now,
    modifiedByUserId: modifiedByUserId ?? userId,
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
  if (patch.uncertaintyNote !== undefined) updateValues.uncertaintyNote = patch.uncertaintyNote;
  if (patch.photoCount !== undefined) updateValues.photoCount = patch.photoCount;
  if (patch.portionRatio !== undefined) updateValues.portionRatio = patch.portionRatio;

  const [updated] = await db
    .update(meals)
    .set(updateValues)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .returning();

  if (!updated) {
    return null;
  }

  const nameMap = await resolveUserNameMap(db, [
    updated.loggedByUserId,
    updated.modifiedByUserId,
  ]);
  const dto = toMealDto(updated, nameMap);

  if (learnMemory) {
    await upsertFoodMemory(db, {
      userId,
      title: dto.title,
      mealType: dto.mealType,
      calories: dto.calories,
      proteinG: dto.proteinG,
      carbsG: dto.carbsG,
      fatG: dto.fatG,
      items: dto.items,
      now,
    });
  }

  return dto;
}

export async function updateMealRecordForActor(
  db: FitLahDb,
  actorUserId: string,
  mealId: string,
  patch: z.infer<typeof updateMealSchema> & { confidence?: string },
  now = new Date(),
): Promise<MealDto | null> {
  const existing = await db
    .select({ id: meals.id, userId: meals.userId })
    .from(meals)
    .where(eq(meals.id, mealId))
    .limit(1);

  if (!existing[0]) {
    return null;
  }

  await assertCanAccessUserMeals(db, actorUserId, existing[0].userId, "edit");
  return updateMealRecord(
    db,
    existing[0].userId,
    mealId,
    patch,
    now,
    true,
    actorUserId,
  );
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

export async function deleteMealRecordForActor(
  db: FitLahDb,
  actorUserId: string,
  mealId: string,
): Promise<boolean> {
  const existing = await db
    .select({ id: meals.id, userId: meals.userId })
    .from(meals)
    .where(eq(meals.id, mealId))
    .limit(1);

  if (!existing[0]) {
    return false;
  }

  await assertCanAccessUserMeals(db, actorUserId, existing[0].userId, "edit");
  return deleteMealRecord(db, existing[0].userId, mealId);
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

export async function getMealByIdForUser(
  db: FitLahDb,
  userId: string,
  mealId: string,
): Promise<MealDto | null> {
  const rows = await db
    .select()
    .from(meals)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .limit(1);

  return rows[0] ? toMealDto(rows[0]) : null;
}
