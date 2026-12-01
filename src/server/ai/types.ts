import { z } from "zod";
import { mealItemSchema, mealTypeSchema } from "@/server/domain/meals-service";

export const aiConfidenceSchema = z.enum(["high", "medium", "low"]);

export const mealDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  mealType: mealTypeSchema.optional(),
  relativeDate: z.enum(["today", "yesterday", "explicit", "ambiguous"]).default("today"),
  explicitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  calories: z.number().int().min(0).max(10000),
  proteinG: z.number().min(0).max(500).default(0),
  carbsG: z.number().min(0).max(1000).default(0),
  fatG: z.number().min(0).max(500).default(0),
  confidence: aiConfidenceSchema.default("medium"),
  items: z.array(mealItemSchema).max(15).default([]),
  notes: z.string().trim().max(300).optional().nullable(),
  isExplicitRepeat: z.boolean().default(false),
});

export const aiInterpretationSchema = z.object({
  intent: z.enum([
    "log_meal",
    "correct_meal",
    "merge_detail",
    "delete_meal",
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
      calories: z.number().int().min(0).max(10000).optional(),
      proteinG: z.number().min(0).max(500).optional(),
      carbsG: z.number().min(0).max(1000).optional(),
      fatG: z.number().min(0).max(500).optional(),
      notes: z.string().trim().max(300).optional().nullable(),
      items: z.array(mealItemSchema).max(15).optional(),
      confidence: aiConfidenceSchema.optional(),
    })
    .optional()
    .nullable(),
});

export type AIInterpretation = z.infer<typeof aiInterpretationSchema>;

export interface InterpretMessageContext {
  userText: string;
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
    inMergeWindow: boolean;
  } | null;
  correlationId: string;
}
