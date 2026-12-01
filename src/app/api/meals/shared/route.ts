import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getDailyAiUsage, recordAiUsage } from "@/server/domain/ai-usage-service";
import { listTopFoodMemory } from "@/server/domain/food-memory-service";
import { listDailyMeals } from "@/server/domain/meals-service";
import { AuthorizationError } from "@/server/domain/partner-service";
import {
  createSharedMeal,
  sharedMealAllocationSchema,
} from "@/server/domain/shared-meal-service";
import { createCorrelationId } from "@/server/logger";
import { formatDateInTimezone } from "@/server/time";
import { validateImageAttachments } from "@/shared/media-limits";

export const dynamic = "force-dynamic";

const estimateSharedSchema = z.object({
  action: z.literal("estimate"),
  text: z.string().trim().max(400).optional().default(""),
  images: z
    .array(
      z.object({
        mimeType: z.string().min(1),
        dataUrl: z.string().min(1),
        sizeBytes: z.number().int().nonnegative().optional(),
      }),
    )
    .max(4)
    .optional()
    .default([]),
});

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const json = await request.json().catch(() => null);

  // Mode 1: Single-photo / text AI total meal estimation before portion splitting
  if (json && typeof json === "object" && (json as { action?: string }).action === "estimate") {
    const parsed = estimateSharedSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid estimation payload.", correlationId },
        { status: 400 },
      );
    }

    const validatedImages = validateImageAttachments(parsed.data.images);
    if (!validatedImages.ok) {
      const status =
        validatedImages.code === "IMAGE_TOO_LARGE" ||
        validatedImages.code === "TOTAL_PAYLOAD_TOO_LARGE"
          ? 413
          : 400;
      return NextResponse.json(
        { error: validatedImages.message, correlationId },
        { status },
      );
    }

    const now = new Date();
    const todayDate = formatDateInTimezone(now, user.timezone);
    const budget = await getDailyAiUsage(db, user.id, todayDate, {
      isDemo: user.isDemo,
      now,
    });
    if (budget.isExceeded) {
      return NextResponse.json(
        {
          error:
            "AI budget or rate limit reached. You can still enter total calories manually below.",
          errorCode: budget.blockReason,
          correlationId,
        },
        { status: 429 },
      );
    }

    try {
      const [provider, dailySummary, foodMemory] = await Promise.all([
        getActiveAIProvider(),
        listDailyMeals(db, user.id, todayDate),
        listTopFoodMemory(db, user.id, 6),
      ]);

      const result = await provider.interpretMealMessage({
        userText: parsed.data.text || "Estimate this full shared meal before splitting portions.",
        images: validatedImages.images,
        todayDate,
        timezone: user.timezone,
        dailyTotals: dailySummary.totals,
        dailyGoal: {
          calories: user.dailyCalorieGoal,
          proteinG: user.dailyProteinGoalG,
        },
        recentMeal: null,
        foodMemory,
        correlationId,
      });

      await recordAiUsage(db, {
        userId: user.id,
        correlationId,
        provider: provider.name,
        modelId: result.modelId,
        operation: result.operation,
        promptTokens: result.usage.promptTokens,
        completionTokens: result.usage.completionTokens,
        totalTokens: result.usage.totalTokens,
        latencyMs: result.latencyMs,
        status: "ok",
        usageDate: todayDate,
        now,
      });

      const draft = result.interpretation.meal;
      return NextResponse.json({
        estimate: {
          title: draft?.title ?? (parsed.data.text || "Shared Meal"),
          calories: draft?.calories ?? 650,
          proteinG: draft?.proteinG ?? 30,
          carbsG: draft?.carbsG ?? 70,
          fatG: draft?.fatG ?? 22,
          confidence: draft?.confidence ?? "medium",
          uncertaintyNote:
            draft?.uncertaintyNote ?? "Shared photo estimate (±15–20%; adjust portions below)",
          photoCount: validatedImages.images.length,
          source: validatedImages.images.length > 0 ? "assistant_photo" : "assistant_text",
        },
        modelUsed: result.modelId,
        correlationId,
      });
    } catch {
      return NextResponse.json(
        {
          error:
            "AI estimator is temporarily unavailable. You can still enter total calories manually and split portions.",
          correlationId,
        },
        { status: 502 },
      );
    }
  }

  // Mode 2: Save shared meal with independent portions & partner permission check
  const parsed = sharedMealAllocationSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid shared meal payload.", correlationId },
      { status: 400 },
    );
  }

  try {
    const result = await createSharedMeal(db, {
      actorUserId: user.id,
      actorTimezone: user.timezone,
      partnerUserId: parsed.data.partnerUserId,
      title: parsed.data.title,
      mealType: parsed.data.mealType,
      mealDate: parsed.data.mealDate,
      totalCalories: parsed.data.totalCalories,
      totalProteinG: parsed.data.totalProteinG,
      totalCarbsG: parsed.data.totalCarbsG,
      totalFatG: parsed.data.totalFatG,
      actorPortionRatio: parsed.data.actorPortionRatio,
      partnerPortionRatio: parsed.data.partnerPortionRatio,
      notes: parsed.data.notes ?? null,
      source: parsed.data.source,
      confidence: parsed.data.confidence,
      uncertaintyNote: parsed.data.uncertaintyNote ?? undefined,
      photoCount: parsed.data.photoCount,
    });
    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json(
      { error: "Failed to save shared meal.", correlationId },
      { status: 500 },
    );
  }
}
