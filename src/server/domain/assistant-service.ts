import { and, desc, eq } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { assistantMessages, type MealUndoSnapshot } from "@/server/db/schema";
import { AIServiceError, type AIProvider } from "@/server/ai/provider";
import {
  getDailyAiUsage,
  recordAiUsage,
  type AiBudgetOverrides,
  type DailyAiUsageSummary,
} from "@/server/domain/ai-usage-service";
import { listTopFoodMemory } from "@/server/domain/food-memory-service";
import {
  createMealRecord,
  deleteMealRecord,
  getMealByIdForUser,
  getMostRecentMeal,
  listDailyMeals,
  updateMealRecord,
  type MealDto,
  type MealType,
} from "@/server/domain/meals-service";
import { resolveLinkedPartnerByName } from "@/server/domain/partner-service";
import { createSharedMeal } from "@/server/domain/shared-meal-service";
import {
  evaluateRecipientGuard,
  hasAmbiguousDatePhrase,
} from "@/server/domain/recipient-guard";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";
import {
  formatDateInTimezone,
  isValidCalendarDate,
  shiftCalendarDate,
} from "@/server/time";
import type { AuthenticatedUser } from "@/server/auth/session";
import type { ValidatedImageAttachment } from "@/shared/media-limits";

export const MERGE_WINDOW_MS = 5 * 60 * 1000; // 5-minute bounded merge window

export interface AssistantMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: string;
  provider: string | null;
  linkedMealId: string | null;
  correlationId: string;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
}

export interface ProcessAssistantResult {
  correlationId: string;
  deduplicated: boolean;
  status: "saved" | "answered" | "needs_clarification" | "failed";
  provider: string;
  modelLabel: string;
  modelUsed?: string | null;
  userMessage: AssistantMessageDto;
  assistantMessage: AssistantMessageDto;
  meal: MealDto | null;
  deletedMealId?: string | null;
  usage?: DailyAiUsageSummary;
}

function toMessageDto(row: typeof assistantMessages.$inferSelect): AssistantMessageDto {
  return {
    id: row.id,
    role: row.role === "user" ? "user" : "assistant",
    content: row.content,
    status: row.status,
    provider: row.provider,
    linkedMealId: row.linkedMealId,
    correlationId: row.correlationId,
    createdAt: row.createdAt.toISOString(),
    metadata: (row.metadataJson as Record<string, unknown> | null) ?? null,
  };
}

function snapshotMeal(meal: MealDto): MealUndoSnapshot {
  return {
    mealId: meal.id,
    title: meal.title,
    mealType: meal.mealType,
    mealDate: meal.mealDate,
    calories: meal.calories,
    proteinG: meal.proteinG,
    carbsG: meal.carbsG,
    fatG: meal.fatG,
    notes: meal.notes,
    confidence: meal.confidence,
    uncertaintyNote: meal.uncertaintyNote,
    items: meal.items,
  };
}

export async function listAssistantMessages(
  db: FitLahDb,
  userId: string,
  limit = 40,
): Promise<AssistantMessageDto[]> {
  const rows = await db
    .select()
    .from(assistantMessages)
    .where(eq(assistantMessages.userId, userId))
    .orderBy(desc(assistantMessages.createdAt))
    .limit(limit);

  return rows.reverse().map(toMessageDto);
}

/**
 * Authoritative assistant message processor.
 * Supports text + multimodal meal photos, smart food memory, bounded merge window,
 * conversational corrections & undo, deterministic recipient/date guards,
 * idempotency deduplication, and per-user daily AI budget protection.
 */
export async function processAssistantMessage(params: {
  db: FitLahDb;
  user: AuthenticatedUser;
  provider: AIProvider;
  text: string;
  images?: ValidatedImageAttachment[];
  channel?: "web" | "whatsapp";
  clientMessageId?: string | null;
  correlationId?: string | null;
  budgetOverrides?: AiBudgetOverrides;
  now?: Date;
}): Promise<ProcessAssistantResult> {
  const { db, user, provider } = params;
  const channel = params.channel ?? "web";
  const images = params.images ?? [];
  const rawText = params.text.trim();
  const displayUserText =
    rawText.length > 0
      ? images.length > 0
        ? `[${images.length} photo${images.length > 1 ? "s" : ""}] ${rawText}`
        : rawText
      : `[Uploaded ${images.length} meal photo${images.length > 1 ? "s" : ""}]`;

  const correlationId = createCorrelationId(params.correlationId);
  const now = params.now ?? new Date();
  const actorHash = hashIdentifier(user.id);
  const started = Date.now();
  const todayDate = formatDateInTimezone(now, user.timezone);
  const operation: "text" | "vision" = images.length > 0 ? "vision" : "text";

  // 1. Idempotency check for repeated delivery of same clientMessageId
  if (params.clientMessageId) {
    const existingUserRows = await db
      .select()
      .from(assistantMessages)
      .where(
        and(
          eq(assistantMessages.userId, user.id),
          eq(assistantMessages.channel, channel),
          eq(assistantMessages.clientMessageId, params.clientMessageId),
          eq(assistantMessages.role, "user"),
        ),
      )
      .limit(1);

    if (existingUserRows[0]) {
      const existingUser = existingUserRows[0];
      const existingReplyRows = await db
        .select()
        .from(assistantMessages)
        .where(
          and(
            eq(assistantMessages.userId, user.id),
            eq(assistantMessages.correlationId, existingUser.correlationId),
            eq(assistantMessages.role, "assistant"),
          ),
        )
        .orderBy(desc(assistantMessages.createdAt))
        .limit(1);

      const existingReply = existingReplyRows[0];
      const replyStatus = (existingReply?.status ?? existingUser.status) as ProcessAssistantResult["status"];
      const usage = await getDailyAiUsage(db, user.id, todayDate, {
        isDemo: user.isDemo,
        now,
        overrides: params.budgetOverrides,
      });

      logEvent({
        level: "info",
        event: "assistant.message.deduplicated",
        correlationId,
        actorHash,
        status: replyStatus,
        provider: provider.name,
      });

      return {
        correlationId: existingUser.correlationId,
        deduplicated: true,
        status:
          replyStatus === "saved" ||
          replyStatus === "answered" ||
          replyStatus === "needs_clarification" ||
          replyStatus === "failed"
            ? replyStatus
            : "answered",
        provider: existingReply?.provider ?? provider.name,
        modelLabel: provider.modelLabel,
        userMessage: toMessageDto(existingUser),
        assistantMessage: existingReply
          ? toMessageDto(existingReply)
          : toMessageDto(existingUser),
        meal: null,
        usage,
      };
    }
  }

  // 2. Persist user message as "pending" first for crash/audit traceability
  const [userRow] = await db
    .insert(assistantMessages)
    .values({
      userId: user.id,
      channel,
      clientMessageId: params.clientMessageId ?? null,
      correlationId,
      role: "user",
      content: displayUserText,
      status: "pending",
      provider: provider.name,
      metadataJson: images.length > 0 ? { photoCount: images.length } : undefined,
      createdAt: now,
    })
    .returning();

  const [dailySummary, recentMeal, foodMemories] = await Promise.all([
    listDailyMeals(db, user.id, todayDate),
    getMostRecentMeal(db, user.id),
    listTopFoodMemory(db, user.id, 8),
  ]);

  const inMergeWindow = Boolean(
    recentMeal?.mergeWindowExpiresAt &&
      new Date(recentMeal.mergeWindowExpiresAt).getTime() > now.getTime(),
  );

  // 3. Deterministic pre-check for ambiguous date or third-party recipient BEFORE AI call
  let resolvedPartnerTarget: {
    partnerUserId: string;
    partnerDisplayName: string;
    isShared: boolean;
    actorShareRatio: number;
  } | null = null;

  if (rawText.length > 0) {
    const preRecipientGuard = evaluateRecipientGuard(rawText, null);
    if (!preRecipientGuard.isSelf && preRecipientGuard.ambiguousRecipient) {
      const linked = await resolveLinkedPartnerByName(
        db,
        user.id,
        preRecipientGuard.ambiguousRecipient,
      );

      if (!linked) {
        const clarifyText = `Before I save anything: is this meal for you, or for ${preRecipientGuard.ambiguousRecipient}? FitLah never logs to another person's account without explicit permission.`;
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: "none",
            metadataJson: {
              intent: "clarify",
              clarificationReason: preRecipientGuard.reason,
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: await getDailyAiUsage(db, user.id, todayDate, {
            isDemo: user.isDemo,
            now,
            overrides: params.budgetOverrides,
          }),
        };
      }

      if (!linked.canLogMeals) {
        const deniedText = `Permission denied: ${linked.partnerDisplayName} has not enabled "Log meals" access for you. Ask them to update permissions in Together.`;
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: deniedText,
            status: "needs_clarification",
            provider: "none",
            metadataJson: {
              intent: "clarify",
              errorCode: "PERMISSION_DENIED",
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: await getDailyAiUsage(db, user.id, todayDate, {
            isDemo: user.isDemo,
            now,
            overrides: params.budgetOverrides,
          }),
        };
      }

      const isShared = /\b(shared|split|and\s+me|and\s+myself|together|both)\b/i.test(rawText);
      const ratioMatch = rawText.match(/\b(\d{2})\s*\/\s*(\d{2})\b/);
      let actorShareRatio = 0.5;
      if (ratioMatch) {
        const firstPct = Number.parseInt(ratioMatch[1], 10);
        if (firstPct >= 5 && firstPct <= 95) {
          actorShareRatio = firstPct / 100;
        }
      }

      resolvedPartnerTarget = {
        partnerUserId: linked.partnerUserId,
        partnerDisplayName: linked.partnerDisplayName,
        isShared,
        actorShareRatio,
      };
    }

    if (hasAmbiguousDatePhrase(rawText)) {
      const clarifyText =
        "Which date was this meal for? Please specify today, yesterday, or a YYYY-MM-DD date so I log it to the right day.";
      await db
        .update(assistantMessages)
        .set({ status: "needs_clarification" })
        .where(eq(assistantMessages.id, userRow.id));

      const [replyRow] = await db
        .insert(assistantMessages)
        .values({
          userId: user.id,
          channel,
          correlationId,
          role: "assistant",
          content: clarifyText,
          status: "needs_clarification",
          provider: "none",
          metadataJson: {
            intent: "clarify",
            clarificationReason: "Ambiguous date phrase",
          },
          createdAt: new Date(now.getTime() + 1),
        })
        .returning();

      return {
        correlationId,
        deduplicated: false,
        status: "needs_clarification",
        provider: provider.name,
        modelLabel: provider.modelLabel,
        userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
        assistantMessage: toMessageDto(replyRow),
        meal: null,
        usage: await getDailyAiUsage(db, user.id, todayDate, {
          isDemo: user.isDemo,
          now,
          overrides: params.budgetOverrides,
        }),
      };
    }
  }

  // 4. Budget & rate-limit protection check BEFORE invoking AI provider
  const budgetBefore = await getDailyAiUsage(db, user.id, todayDate, {
    isDemo: user.isDemo,
    now,
    overrides: params.budgetOverrides,
  });
  if (budgetBefore.isExceeded) {
    await recordAiUsage(db, {
      userId: user.id,
      correlationId,
      provider: provider.name,
      modelId: "budget-guard",
      operation,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs: 0,
      status: "budget_blocked",
      usageDate: todayDate,
      now,
    });

    const isRateLimited =
      budgetBefore.blockReason === "USER_RATE_LIMITED" ||
      budgetBefore.blockReason === "APP_RATE_LIMITED";
    const errorCode = isRateLimited ? "RATE_LIMITED" : "BUDGET_EXCEEDED";
    const budgetMsg =
      budgetBefore.blockReason === "APP_DAILY_BUDGET_EXCEEDED"
        ? "FitLah's shared daily AI credit cap has been reached for today. Nothing was saved — Manual Log remains 100% available."
        : isRateLimited
          ? "Too many AI requests in the last minute. Please wait a moment and retry, or use Manual Log."
          : `Daily AI limit reached (${budgetBefore.requestsUsed}/${budgetBefore.requestLimit} requests). Nothing was saved — you can continue logging meals anytime using Manual Log.`;

    await db
      .update(assistantMessages)
      .set({ status: "failed", metadataJson: { errorCode } })
      .where(eq(assistantMessages.id, userRow.id));

    const [replyRow] = await db
      .insert(assistantMessages)
      .values({
        userId: user.id,
        channel,
        correlationId,
        role: "assistant",
        content: budgetMsg,
        status: "failed",
        provider: provider.name,
        metadataJson: { errorCode },
        createdAt: new Date(now.getTime() + 1),
      })
      .returning();

    return {
      correlationId,
      deduplicated: false,
      status: "failed",
      provider: provider.name,
      modelLabel: provider.modelLabel,
      userMessage: toMessageDto({ ...userRow, status: "failed" }),
      assistantMessage: toMessageDto(replyRow),
      meal: null,
      usage: budgetBefore,
    };
  }

  // 5. Call AI provider strictly as an interpreter
  try {
    const aiResult = await provider.interpretMealMessage({
      userText: rawText,
      images,
      todayDate,
      timezone: user.timezone,
      dailyTotals: dailySummary.totals,
      dailyGoal: {
        calories: user.dailyCalorieGoal,
        proteinG: user.dailyProteinGoalG,
      },
      recentMeal: recentMeal
        ? {
            id: recentMeal.id,
            title: recentMeal.title,
            mealType: recentMeal.mealType,
            mealDate: recentMeal.mealDate,
            calories: recentMeal.calories,
            proteinG: recentMeal.proteinG,
            carbsG: recentMeal.carbsG,
            fatG: recentMeal.fatG,
            source: recentMeal.source,
            photoCount: recentMeal.photoCount,
            inMergeWindow,
          }
        : null,
      foodMemory: foodMemories,
      correlationId,
    });

    await recordAiUsage(db, {
      userId: user.id,
      correlationId,
      provider: provider.name,
      modelId: aiResult.modelId,
      operation: aiResult.operation,
      promptTokens: aiResult.usage.promptTokens,
      completionTokens: aiResult.usage.completionTokens,
      totalTokens: aiResult.usage.totalTokens,
      latencyMs: aiResult.latencyMs,
      status: "ok",
      usageDate: todayDate,
      now,
    });

    const usageAfter = await getDailyAiUsage(db, user.id, todayDate, {
      isDemo: user.isDemo,
      now,
      overrides: params.budgetOverrides,
    });
    const interpretation = aiResult.interpretation;

    // Re-check recipient guard with AI-proposed recipientName (skip if already resolved to an authorized partner)
    if (!resolvedPartnerTarget) {
      const postRecipientGuard = evaluateRecipientGuard(rawText, interpretation.recipientName);
      if (!postRecipientGuard.isSelf) {
        const clarifyText = `I paused before logging: should I log this for you, or for ${postRecipientGuard.ambiguousRecipient}?`;
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: provider.name,
            metadataJson: {
              intent: "clarify",
              modelId: aiResult.modelId,
              clarificationReason: postRecipientGuard.reason,
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          modelUsed: aiResult.modelId,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: usageAfter,
        };
      }
    }

    // 6. Execute deterministic server action based on validated intent
    if (interpretation.intent === "undo_last") {
      const lastSavedRows = await db
        .select()
        .from(assistantMessages)
        .where(
          and(
            eq(assistantMessages.userId, user.id),
            eq(assistantMessages.role, "assistant"),
            eq(assistantMessages.status, "saved"),
          ),
        )
        .orderBy(desc(assistantMessages.createdAt))
        .limit(1);

      const lastSaved = lastSavedRows[0];
      const lastMeta = lastSaved?.metadataJson;

      if (lastMeta?.previousMealSnapshot) {
        const snap = lastMeta.previousMealSnapshot;
        const restored = await updateMealRecord(
          db,
          user.id,
          snap.mealId,
          {
            title: snap.title,
            mealType: snap.mealType as MealType,
            mealDate: snap.mealDate,
            calories: snap.calories,
            proteinG: snap.proteinG,
            carbsG: snap.carbsG,
            fatG: snap.fatG,
            notes: snap.notes,
            confidence: snap.confidence,
            uncertaintyNote: snap.uncertaintyNote,
            items: snap.items,
          },
          now,
        );

        if (restored) {
          const undoText = `Restored "${restored.title}" back to ${restored.calories} kcal.`;
          await db
            .update(assistantMessages)
            .set({ status: "saved", linkedMealId: restored.id })
            .where(eq(assistantMessages.id, userRow.id));

          const [replyRow] = await db
            .insert(assistantMessages)
            .values({
              userId: user.id,
              channel,
              correlationId,
              role: "assistant",
              content: undoText,
              status: "saved",
              provider: provider.name,
              linkedMealId: restored.id,
              metadataJson: {
                intent: "undo_last",
                action: "restored",
                modelId: aiResult.modelId,
              },
              createdAt: new Date(now.getTime() + 1),
            })
            .returning();

          return {
            correlationId,
            deduplicated: false,
            status: "saved",
            provider: provider.name,
            modelLabel: provider.modelLabel,
            modelUsed: aiResult.modelId,
            userMessage: toMessageDto({
              ...userRow,
              status: "saved",
              linkedMealId: restored.id,
            }),
            assistantMessage: toMessageDto(replyRow),
            meal: restored,
            usage: usageAfter,
          };
        }
      }

      if (lastSaved?.linkedMealId && lastMeta?.action === "created") {
        const target = await getMealByIdForUser(db, user.id, lastSaved.linkedMealId);
        if (target) {
          await deleteMealRecord(db, user.id, target.id);
          const undoText = `Undid and removed "${target.title}" (${target.calories} kcal).`;
          await db
            .update(assistantMessages)
            .set({ status: "saved" })
            .where(eq(assistantMessages.id, userRow.id));

          const [replyRow] = await db
            .insert(assistantMessages)
            .values({
              userId: user.id,
              channel,
              correlationId,
              role: "assistant",
              content: undoText,
              status: "saved",
              provider: provider.name,
              metadataJson: {
                intent: "undo_last",
                action: "deleted",
                modelId: aiResult.modelId,
              },
              createdAt: new Date(now.getTime() + 1),
            })
            .returning();

          return {
            correlationId,
            deduplicated: false,
            status: "saved",
            provider: provider.name,
            modelLabel: provider.modelLabel,
            modelUsed: aiResult.modelId,
            userMessage: toMessageDto({ ...userRow, status: "saved" }),
            assistantMessage: toMessageDto(replyRow),
            meal: null,
            deletedMealId: target.id,
            usage: usageAfter,
          };
        }
      }

      const nothingToUndo = "There is no recent assistant meal change to undo.";
      await db
        .update(assistantMessages)
        .set({ status: "answered" })
        .where(eq(assistantMessages.id, userRow.id));

      const [replyRow] = await db
        .insert(assistantMessages)
        .values({
          userId: user.id,
          channel,
          correlationId,
          role: "assistant",
          content: nothingToUndo,
          status: "answered",
          provider: provider.name,
          metadataJson: { intent: "undo_last", action: "noop", modelId: aiResult.modelId },
          createdAt: new Date(now.getTime() + 1),
        })
        .returning();

      return {
        correlationId,
        deduplicated: false,
        status: "answered",
        provider: provider.name,
        modelLabel: provider.modelLabel,
        modelUsed: aiResult.modelId,
        userMessage: toMessageDto({ ...userRow, status: "answered" }),
        assistantMessage: toMessageDto(replyRow),
        meal: null,
        usage: usageAfter,
      };
    }

    if (interpretation.intent === "log_meal" && interpretation.meal) {
      const draft = interpretation.meal;

      if (draft.relativeDate === "ambiguous") {
        const clarifyText =
          "Which date should I save this meal under (today, yesterday, or YYYY-MM-DD)?";
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: provider.name,
            metadataJson: {
              intent: "clarify",
              modelId: aiResult.modelId,
              clarificationReason: "Ambiguous date",
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          modelUsed: aiResult.modelId,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: usageAfter,
        };
      }

      let targetDate = todayDate;
      if (draft.relativeDate === "yesterday") {
        targetDate = shiftCalendarDate(todayDate, -1);
      } else if (
        draft.relativeDate === "explicit" &&
        draft.explicitDate &&
        isValidCalendarDate(draft.explicitDate)
      ) {
        targetDate = draft.explicitDate;
      }

      const mealSource =
        images.length > 0
          ? ("assistant_photo" as const)
          : channel === "whatsapp"
            ? ("whatsapp" as const)
            : ("assistant_text" as const);

      let createdMeal: MealDto;
      let finalReplyText = interpretation.replyText;

      if (resolvedPartnerTarget?.isShared) {
        const shared = await createSharedMeal(db, {
          actorUserId: user.id,
          actorTimezone: user.timezone,
          partnerUserId: resolvedPartnerTarget.partnerUserId,
          title: draft.title,
          mealType: draft.mealType,
          mealDate: targetDate,
          totalCalories: draft.calories,
          totalProteinG: draft.proteinG,
          totalCarbsG: draft.carbsG,
          totalFatG: draft.fatG,
          actorPortionRatio: resolvedPartnerTarget.actorShareRatio,
          notes: draft.notes ?? null,
          source: mealSource,
          confidence: draft.confidence,
          uncertaintyNote: draft.uncertaintyNote ?? undefined,
          photoCount: images.length,
          now,
        });
        createdMeal = shared.actorMeal;
        finalReplyText = `Logged shared "${draft.title}": ${shared.actorMeal.calories} kcal for you (${Math.round(shared.actorMeal.portionRatio * 100)}%) and ${shared.partnerMeal.calories} kcal for ${resolvedPartnerTarget.partnerDisplayName} (${Math.round(shared.partnerMeal.portionRatio * 100)}%).`;
      } else {
        createdMeal = await createMealRecord(db, {
          userId: resolvedPartnerTarget ? resolvedPartnerTarget.partnerUserId : user.id,
          loggedByUserId: user.id,
          timezone: user.timezone,
          title: draft.title,
          mealType: draft.mealType,
          mealDate: targetDate,
          calories: draft.calories,
          proteinG: draft.proteinG,
          carbsG: draft.carbsG,
          fatG: draft.fatG,
          notes: draft.notes ?? null,
          source: mealSource,
          confidence: draft.confidence,
          uncertaintyNote: draft.uncertaintyNote ?? undefined,
          photoCount: images.length,
          items: draft.items,
          mergeWindowMs: resolvedPartnerTarget ? undefined : MERGE_WINDOW_MS,
          now,
        });
        if (resolvedPartnerTarget) {
          finalReplyText = `Logged "${createdMeal.title}" (~${createdMeal.calories} kcal) for ${resolvedPartnerTarget.partnerDisplayName} (attributed to ${user.displayName}).`;
        }
      }

      await db
        .update(assistantMessages)
        .set({ status: "saved", linkedMealId: createdMeal.id })
        .where(eq(assistantMessages.id, userRow.id));

      const [replyRow] = await db
        .insert(assistantMessages)
        .values({
          userId: user.id,
          channel,
          correlationId,
          role: "assistant",
          content: finalReplyText,
          status: "saved",
          provider: provider.name,
          linkedMealId: createdMeal.id,
          metadataJson: {
            intent: "log_meal",
            action: "created",
            confidence: draft.confidence,
            uncertaintyNote: createdMeal.uncertaintyNote ?? undefined,
            modelId: aiResult.modelId,
            photoCount: images.length,
          },
          createdAt: new Date(now.getTime() + 1),
        })
        .returning();

      logEvent({
        level: "info",
        event: "assistant.meal.created",
        correlationId,
        actorHash,
        provider: `${provider.name}:${aiResult.modelId}`,
        durationMs: Date.now() - started,
        status: "saved",
      });

      return {
        correlationId,
        deduplicated: false,
        status: "saved",
        provider: provider.name,
        modelLabel: provider.modelLabel,
        modelUsed: aiResult.modelId,
        userMessage: toMessageDto({
          ...userRow,
          status: "saved",
          linkedMealId: createdMeal.id,
        }),
        assistantMessage: toMessageDto(replyRow),
        meal: createdMeal,
        usage: usageAfter,
      };
    }

    if (
      (interpretation.intent === "correct_meal" ||
        interpretation.intent === "merge_detail") &&
      interpretation.correction
    ) {
      if (!recentMeal) {
        const clarifyText =
          "I couldn't find a recent meal to update. Tell me what you ate or add it with the Manual Log button.";
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: provider.name,
            metadataJson: {
              intent: interpretation.intent,
              action: "no_target_meal",
              modelId: aiResult.modelId,
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          modelUsed: aiResult.modelId,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: usageAfter,
        };
      }

      if (interpretation.intent === "merge_detail" && !inMergeWindow) {
        const clarifyText = `Your last meal ("${recentMeal.title}") was logged more than 5 minutes ago. Should I update that entry or log a new meal?`;
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: provider.name,
            metadataJson: {
              intent: "merge_detail",
              modelId: aiResult.modelId,
              clarificationReason: "Merge window expired",
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          modelUsed: aiResult.modelId,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: usageAfter,
        };
      }

      const previousSnapshot = snapshotMeal(recentMeal);
      const updatedMeal = await updateMealRecord(
        db,
        user.id,
        recentMeal.id,
        {
          ...interpretation.correction,
          photoCount:
            images.length > 0 ? recentMeal.photoCount + images.length : undefined,
        },
        now,
      );

      await db
        .update(assistantMessages)
        .set({ status: "saved", linkedMealId: updatedMeal?.id ?? recentMeal.id })
        .where(eq(assistantMessages.id, userRow.id));

      const [replyRow] = await db
        .insert(assistantMessages)
        .values({
          userId: user.id,
          channel,
          correlationId,
          role: "assistant",
          content: interpretation.replyText,
          status: "saved",
          provider: provider.name,
          linkedMealId: updatedMeal?.id ?? recentMeal.id,
          metadataJson: {
            intent: interpretation.intent,
            action: interpretation.intent === "merge_detail" ? "merged" : "corrected",
            merged: interpretation.intent === "merge_detail",
            modelId: aiResult.modelId,
            previousMealSnapshot: previousSnapshot,
          },
          createdAt: new Date(now.getTime() + 1),
        })
        .returning();

      return {
        correlationId,
        deduplicated: false,
        status: "saved",
        provider: provider.name,
        modelLabel: provider.modelLabel,
        modelUsed: aiResult.modelId,
        userMessage: toMessageDto({
          ...userRow,
          status: "saved",
          linkedMealId: updatedMeal?.id ?? recentMeal.id,
        }),
        assistantMessage: toMessageDto(replyRow),
        meal: updatedMeal,
        usage: usageAfter,
      };
    }

    if (interpretation.intent === "delete_meal") {
      if (!recentMeal) {
        const clarifyText = "There is no recent meal to delete.";
        await db
          .update(assistantMessages)
          .set({ status: "needs_clarification" })
          .where(eq(assistantMessages.id, userRow.id));

        const [replyRow] = await db
          .insert(assistantMessages)
          .values({
            userId: user.id,
            channel,
            correlationId,
            role: "assistant",
            content: clarifyText,
            status: "needs_clarification",
            provider: provider.name,
            metadataJson: {
              intent: "delete_meal",
              action: "no_target_meal",
              modelId: aiResult.modelId,
            },
            createdAt: new Date(now.getTime() + 1),
          })
          .returning();

        return {
          correlationId,
          deduplicated: false,
          status: "needs_clarification",
          provider: provider.name,
          modelLabel: provider.modelLabel,
          modelUsed: aiResult.modelId,
          userMessage: toMessageDto({ ...userRow, status: "needs_clarification" }),
          assistantMessage: toMessageDto(replyRow),
          meal: null,
          usage: usageAfter,
        };
      }

      await deleteMealRecord(db, user.id, recentMeal.id);

      await db
        .update(assistantMessages)
        .set({ status: "saved" })
        .where(eq(assistantMessages.id, userRow.id));

      const [replyRow] = await db
        .insert(assistantMessages)
        .values({
          userId: user.id,
          channel,
          correlationId,
          role: "assistant",
          content: interpretation.replyText,
          status: "saved",
          provider: provider.name,
          metadataJson: {
            intent: "delete_meal",
            action: "deleted",
            modelId: aiResult.modelId,
          },
          createdAt: new Date(now.getTime() + 1),
        })
        .returning();

      return {
        correlationId,
        deduplicated: false,
        status: "saved",
        provider: provider.name,
        modelLabel: provider.modelLabel,
        modelUsed: aiResult.modelId,
        userMessage: toMessageDto({ ...userRow, status: "saved" }),
        assistantMessage: toMessageDto(replyRow),
        meal: null,
        deletedMealId: recentMeal.id,
        usage: usageAfter,
      };
    }

    // question | chatter | clarify -> NEVER writes to meals table
    const nextStatus =
      interpretation.intent === "clarify" ? "needs_clarification" : "answered";

    await db
      .update(assistantMessages)
      .set({ status: nextStatus })
      .where(eq(assistantMessages.id, userRow.id));

    const [replyRow] = await db
      .insert(assistantMessages)
      .values({
        userId: user.id,
        channel,
        correlationId,
        role: "assistant",
        content: interpretation.replyText,
        status: nextStatus,
        provider: provider.name,
        metadataJson: {
          intent: interpretation.intent,
          modelId: aiResult.modelId,
          clarificationReason: interpretation.clarificationReason ?? undefined,
        },
        createdAt: new Date(now.getTime() + 1),
      })
      .returning();

    return {
      correlationId,
      deduplicated: false,
      status: nextStatus,
      provider: provider.name,
      modelLabel: provider.modelLabel,
      modelUsed: aiResult.modelId,
      userMessage: toMessageDto({ ...userRow, status: nextStatus }),
      assistantMessage: toMessageDto(replyRow),
      meal: null,
      usage: usageAfter,
    };
  } catch (err) {
    const errorCode = err instanceof AIServiceError ? err.code : "UPSTREAM_ERROR";

    await recordAiUsage(db, {
      userId: user.id,
      correlationId,
      provider: provider.name,
      modelId: "error",
      operation,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs: Date.now() - started,
      status: "error",
      usageDate: todayDate,
      now,
    });

    const userSafeMessage =
      err instanceof AIServiceError && err.code === "RATE_LIMITED"
        ? "AI assistant is busy right now (rate limit). Your message was not logged — please retry shortly or use Manual Log."
        : err instanceof AIServiceError && err.code === "TIMEOUT"
          ? "AI assistant timed out before saving. Nothing was logged — you can retry or use Manual Log."
          : "AI assistant could not process that right now. Nothing was saved — you can retry or use Manual Log.";

    await db
      .update(assistantMessages)
      .set({
        status: "failed",
        metadataJson: { errorCode },
      })
      .where(eq(assistantMessages.id, userRow.id));

    const [replyRow] = await db
      .insert(assistantMessages)
      .values({
        userId: user.id,
        channel,
        correlationId,
        role: "assistant",
        content: userSafeMessage,
        status: "failed",
        provider: provider.name,
        metadataJson: { errorCode },
        createdAt: new Date(now.getTime() + 1),
      })
      .returning();

    logEvent({
      level: "error",
      event: "assistant.message.failed",
      correlationId,
      actorHash,
      provider: provider.name,
      errorCode,
      durationMs: Date.now() - started,
      status: "failed",
    });

    return {
      correlationId,
      deduplicated: false,
      status: "failed",
      provider: provider.name,
      modelLabel: provider.modelLabel,
      userMessage: toMessageDto({ ...userRow, status: "failed" }),
      assistantMessage: toMessageDto(replyRow),
      meal: null,
      usage: await getDailyAiUsage(db, user.id, todayDate, {
        isDemo: user.isDemo,
        now,
        overrides: params.budgetOverrides,
      }),
    };
  }
}
