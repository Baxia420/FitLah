import { z } from "zod";
import { mealItemSchema, mealTypeSchema } from "@/server/domain/meals-service";
import type { FoodMemoryHint } from "@/server/domain/food-memory-service";
import type { ValidatedImageAttachment } from "@/shared/media-limits";

export const aiConfidenceSchema = z.enum(["high", "medium", "low"]);

/**
 * Resilient item normalizer: handles occasional LLM quirks (e.g. string items
 * or omitted sub-item calories observed during ilmu-glm-5.3 live probing)
 * while still validating strict numeric bounds.
 */
const resilientItemsSchema = z.preprocess((raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === "string" && entry.trim().length > 0) {
        return {
          name: entry.trim().slice(0, 120),
          portion: "1 serving",
          calories: 0,
          proteinG: 0,
          carbsG: 0,
          fatG: 0,
        };
      }
      if (entry && typeof entry === "object") {
        const obj = entry as Record<string, unknown>;
        const name = typeof obj.name === "string" ? obj.name.trim() : "";
        if (!name) return null;
        return {
          name: name.slice(0, 120),
          portion:
            typeof obj.portion === "string" && obj.portion.trim()
              ? obj.portion.trim().slice(0, 80)
              : "1 serving",
          calories:
            typeof obj.calories === "number" && Number.isFinite(obj.calories)
              ? Math.max(0, Math.round(obj.calories))
              : 0,
          proteinG:
            typeof obj.proteinG === "number" && Number.isFinite(obj.proteinG)
              ? Math.max(0, obj.proteinG)
              : 0,
          carbsG:
            typeof obj.carbsG === "number" && Number.isFinite(obj.carbsG)
              ? Math.max(0, obj.carbsG)
              : 0,
          fatG:
            typeof obj.fatG === "number" && Number.isFinite(obj.fatG)
              ? Math.max(0, obj.fatG)
              : 0,
        };
      }
      return null;
    })
    .filter(Boolean);
}, z.array(mealItemSchema).max(15).default([]));

export const mealDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  mealType: mealTypeSchema.optional(),
  relativeDate: z.enum(["today", "yesterday", "explicit", "ambiguous"]).default("today"),
  explicitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  calories: z.coerce.number().int().min(0).max(10000),
  proteinG: z.coerce.number().min(0).max(500).default(0),
  carbsG: z.coerce.number().min(0).max(1000).default(0),
  fatG: z.coerce.number().min(0).max(500).default(0),
  confidence: aiConfidenceSchema.default("medium"),
  uncertaintyNote: z.string().trim().max(240).optional().nullable(),
  items: resilientItemsSchema,
  notes: z.string().trim().max(300).optional().nullable(),
  isExplicitRepeat: z.boolean().default(false),
});

export const aiInterpretationSchema = z.object({
  intent: z.enum([
    "log_meal",
    "correct_meal",
    "merge_detail",
    "delete_meal",
    "undo_last",
    "question",
    "chatter",
    "clarify",
  ]),
  replyText: z.string().trim().min(1).max(1000),
  recipientName: z.string().trim().max(80).optional().nullable(),
  clarificationReason: z.string().trim().max(240).optional().nullable(),
  meal: mealDraftSchema.optional().nullable(),
  correction: z
    .object({
      title: z.string().trim().min(1).max(160).optional(),
      mealType: mealTypeSchema.optional(),
      calories: z.coerce.number().int().min(0).max(10000).optional(),
      proteinG: z.coerce.number().min(0).max(500).optional(),
      carbsG: z.coerce.number().min(0).max(1000).optional(),
      fatG: z.coerce.number().min(0).max(500).optional(),
      notes: z.string().trim().max(300).optional().nullable(),
      items: resilientItemsSchema.optional(),
      confidence: aiConfidenceSchema.optional(),
      uncertaintyNote: z.string().trim().max(240).optional().nullable(),
    })
    .optional()
    .nullable(),
});

export type AIInterpretation = z.infer<typeof aiInterpretationSchema>;

export interface AIUsageMetrics {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIInterpretationResult {
  interpretation: AIInterpretation;
  modelId: string;
  operation: "text" | "vision";
  usage: AIUsageMetrics;
  latencyMs: number;
}

export interface InterpretMessageContext {
  userText: string;
  images?: ValidatedImageAttachment[];
  todayDate: string;
  timezone: string;
  dailyTotals: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    mealCount: number;
  };
  dailyGoal: {
    calories: number;
    proteinG: number;
  };
  recentMeal: {
    id: string;
    title: string;
    mealType: string;
    mealDate: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    source: string;
    photoCount: number;
    inMergeWindow: boolean;
  } | null;
  foodMemory: FoodMemoryHint[];
  correlationId: string;
}
