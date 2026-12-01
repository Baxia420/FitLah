import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { FitLahDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import {
  createMealRecord,
  mealTypeSchema,
  type MealDto,
  type MealType,
} from "@/server/domain/meals-service";
import { assertCanAccessUserMeals, AuthorizationError } from "@/server/domain/partner-service";

export const sharedMealAllocationSchema = z.object({
  partnerUserId: z.string().uuid(),
  title: z.string().trim().min(1, "Meal title is required").max(160),
  mealType: mealTypeSchema.optional(),
  mealDate: z.string().optional(),
  totalCalories: z.coerce.number().int().min(1).max(20000),
  totalProteinG: z.coerce.number().min(0).max(1000).default(0),
  totalCarbsG: z.coerce.number().min(0).max(2000).default(0),
  totalFatG: z.coerce.number().min(0).max(1000).default(0),
  actorPortionRatio: z.coerce.number().min(0.05).max(0.95).default(0.5),
  partnerPortionRatio: z.coerce.number().min(0.05).max(0.95).optional(),
  notes: z.string().trim().max(400).optional().nullable(),
  source: z.enum(["manual", "assistant_text", "assistant_photo", "whatsapp"]).default("manual"),
  confidence: z.enum(["user_exact", "high", "medium", "low"]).default("medium"),
  uncertaintyNote: z.string().trim().max(240).optional().nullable(),
  photoCount: z.coerce.number().int().min(0).max(4).default(0),
});

export interface SharedMealResult {
  sharedMealGroupId: string;
  actorMeal: MealDto;
  partnerMeal: MealDto;
}

function roundMacro(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Logs one shared meal (from a single photo or manual entry) into two distinct
 * user meal records with independently adjustable portions and attribution.
 */
export async function createSharedMeal(
  db: FitLahDb,
  params: {
    actorUserId: string;
    actorTimezone: string;
    partnerUserId: string;
    title: string;
    mealType?: MealType;
    mealDate?: string;
    totalCalories: number;
    totalProteinG: number;
    totalCarbsG: number;
    totalFatG: number;
    actorPortionRatio: number;
    partnerPortionRatio?: number;
    notes?: string | null;
    source: "manual" | "assistant_text" | "assistant_photo" | "whatsapp";
    confidence: "user_exact" | "high" | "medium" | "low";
    uncertaintyNote?: string | null;
    photoCount?: number;
    now?: Date;
  },
): Promise<SharedMealResult> {
  if (params.actorUserId === params.partnerUserId) {
    throw new AuthorizationError("Shared meal partner must be a different account.", 400);
  }

  // Enforce deterministic authorization BEFORE writing either record
  await assertCanAccessUserMeals(db, params.actorUserId, params.partnerUserId, "log");

  const partnerRows = await db
    .select({ id: users.id, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, params.partnerUserId))
    .limit(1);

  const partner = partnerRows[0];
  if (!partner) {
    throw new AuthorizationError("Partner account not found.", 404);
  }

  const actorRatio = Math.min(0.95, Math.max(0.05, params.actorPortionRatio));
  const partnerRatio =
    params.partnerPortionRatio !== undefined
      ? Math.min(0.95, Math.max(0.05, params.partnerPortionRatio))
      : Math.round((1 - actorRatio) * 100) / 100;

  const sharedMealGroupId = crypto.randomUUID();
  const now = params.now ?? new Date();

  const actorPct = Math.round(actorRatio * 100);
  const partnerPct = Math.round(partnerRatio * 100);

  const [actorMeal, partnerMeal] = await Promise.all([
    createMealRecord(db, {
      userId: params.actorUserId,
      loggedByUserId: params.actorUserId,
      timezone: params.actorTimezone,
      title: `${params.title} (${actorPct}% share)`.slice(0, 160),
      mealType: params.mealType,
      mealDate: params.mealDate,
      calories: Math.round(params.totalCalories * actorRatio),
      proteinG: roundMacro(params.totalProteinG * actorRatio),
      carbsG: roundMacro(params.totalCarbsG * actorRatio),
      fatG: roundMacro(params.totalFatG * actorRatio),
      notes: params.notes ?? `Shared meal (${actorPct}% portion)`,
      source: params.source,
      confidence: params.confidence,
      uncertaintyNote: params.uncertaintyNote,
      photoCount: params.photoCount ?? 0,
      sharedMealGroupId,
      portionRatio: actorRatio,
      now,
    }),
    createMealRecord(db, {
      userId: params.partnerUserId,
      loggedByUserId: params.actorUserId,
      timezone: partner.timezone,
      title: `${params.title} (${partnerPct}% share)`.slice(0, 160),
      mealType: params.mealType,
      mealDate: params.mealDate,
      calories: Math.round(params.totalCalories * partnerRatio),
      proteinG: roundMacro(params.totalProteinG * partnerRatio),
      carbsG: roundMacro(params.totalCarbsG * partnerRatio),
      fatG: roundMacro(params.totalFatG * partnerRatio),
      notes: params.notes ?? `Shared meal (${partnerPct}% portion)`,
      source: params.source,
      confidence: params.confidence,
      uncertaintyNote: params.uncertaintyNote,
      photoCount: params.photoCount ?? 0,
      sharedMealGroupId,
      portionRatio: partnerRatio,
      now,
    }),
  ]);

  return {
    sharedMealGroupId,
    actorMeal,
    partnerMeal,
  };
}
