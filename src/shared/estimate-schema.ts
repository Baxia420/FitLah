import { z } from "zod";

/**
 * Shared Zod schema for food estimate items (client & server).
 */

export const estimateItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  portion: z.string().trim().min(1).max(80).default("1 serving"),
  calories: z.coerce.number().int().min(0).max(10000),
  proteinG: z.coerce.number().min(0).max(500).default(0),
  carbsG: z.coerce.number().min(0).max(1000).default(0),
  fatG: z.coerce.number().min(0).max(500).default(0),
  fibreG: z.coerce.number().min(0).max(200).default(0),
});

export const foodEstimateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional().nullable(),
  items: z.array(estimateItemSchema).max(15).default([]),
  calories: z.coerce.number().int().min(0).max(3720),
  proteinG: z.coerce.number().min(0).max(500).default(0),
  carbsG: z.coerce.number().min(0).max(1000).default(0),
  fatG: z.coerce.number().min(0).max(500).default(0),
  fibreG: z.coerce.number().min(0).max(200).default(0),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  uncertaintyNote: z.string().trim().max(240).optional().nullable(),
});

export const estimateRequestSchema = z.object({
  text: z.string().trim().max(1000).optional().default(""),
  images: z
    .array(
      z.object({
        mimeType: z.string().min(1).max(60),
        dataUrl: z.string().min(1),
        sizeBytes: z.number().int().nonnegative().optional(),
      }),
    )
    .max(4)
    .optional()
    .default([]),
});

export type EstimateItem = z.infer<typeof estimateItemSchema>;
export type FoodEstimatePayload = z.infer<typeof foodEstimateSchema>;
