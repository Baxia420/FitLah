import { logEvent } from "@/server/logger";
import { AIServiceError, type AIProvider } from "./provider";
import {
  aiInterpretationSchema,
  type AIInterpretationResult,
  type InterpretMessageContext,
} from "./types";

export interface IlmuProviderConfig {
  baseUrl: string;
  apiKey: string;
  textModelId: string;
  visionModelId: string;
  fallbackModelId?: string;
  timeoutMs: number;
  maxRetries: number;
  fetchImpl?: typeof fetch;
}

const SYSTEM_PROMPT = `You are FitLah's nutrition interpreter for everyday Malaysian and international meals.
You ONLY return a single valid JSON object matching the schema below. Never include markdown fences or extra prose outside JSON.

CRITICAL RULES:
1. You are an interpreter only. Do NOT assume permissions for other users.
2. Only use intent "log_meal" when the user clearly states they ate/drank a meal OR uploads meal photo(s).
3. Questions ("how many calories in...", "how much have I eaten?"), future plans ("thinking of eating...", "I will have..."), or greetings/chatter MUST use intent "question" or "chatter" (never "log_meal").
4. If the user is correcting their recent meal ("actually it was half rice", "change calories to 500"), use intent "correct_meal" with updated totals in "correction".
5. If recentMeal.inMergeWindow is true and the user adds a follow-up detail or side item ("with extra sambal", "plus teh o ais", "half rice"), use intent "merge_detail" with the updated combined totals in "correction".
6. If the user says "undo" or "undo last", use intent "undo_last". If they explicitly say "delete last meal" or "remove that meal", use intent "delete_meal".
7. Phrases like "for breakfast", "for lunch", "for dinner", "for nasi", "for yesterday", "for today" are NEVER person/recipient names. Leave recipientName null unless another person is explicitly named.
8. If the user refers to "my usual ..." or a dish present in foodMemory, prefer the user's saved foodMemory macros unless they specify a change.
9. Always include a realistic "confidence" ("high" | "medium" | "low") and a short "uncertaintyNote" (e.g. "Estimate ±15%; coconut milk & oil vary") for meal estimates.
10. Keep replyText concise, friendly, and clear that nutrition values are estimates.

JSON Schema:
{
  "intent": "log_meal" | "correct_meal" | "merge_detail" | "delete_meal" | "undo_last" | "question" | "chatter" | "clarify",
  "replyText": string,
  "recipientName": string | null,
  "clarificationReason": string | null,
  "meal": {
    "title": string,
    "mealType": "breakfast" | "lunch" | "dinner" | "snack",
    "relativeDate": "today" | "yesterday" | "explicit" | "ambiguous",
    "explicitDate": "YYYY-MM-DD" | null,
    "calories": integer,
    "proteinG": number,
    "carbsG": number,
    "fatG": number,
    "confidence": "high" | "medium" | "low",
    "uncertaintyNote": string | null,
    "items": [{ "name": string, "portion": string, "calories": integer, "proteinG": number, "carbsG": number, "fatG": number }],
    "notes": string | null,
    "isExplicitRepeat": boolean
  } | null,
  "correction": {
    "title": string,
    "mealType": "breakfast" | "lunch" | "dinner" | "snack",
    "calories": integer,
    "proteinG": number,
    "carbsG": number,
    "fatG": number,
    "notes": string | null,
    "confidence": "high" | "medium" | "low",
    "uncertaintyNote": string | null
  } | null
}`;

function extractJsonObject(rawContent: string): unknown {
  const trimmed = rawContent.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new AIServiceError(
      "MALFORMED_OUTPUT",
      "AI response did not contain a valid JSON object.",
      false,
    );
  }
}

export class IlmuProvider implements AIProvider {
  public readonly name = "ilmu" as const;
  public readonly modelLabel: string;
  private readonly config: IlmuProviderConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(config: IlmuProviderConfig) {
    this.config = config;
    this.modelLabel =
      config.textModelId && config.visionModelId
        ? `ILMU (${config.textModelId} + ${config.visionModelId})`
        : "ILMU (unconfigured)";
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public selectModelSequence(hasImages: boolean): string[] {
    const primary = hasImages ? this.config.visionModelId : this.config.textModelId;
    const sequence = [primary].filter(Boolean);
    const fallback = this.config.fallbackModelId?.trim();
    if (fallback && fallback !== primary && this.config.maxRetries > 0) {
      sequence.push(fallback);
    }
    return sequence;
  }

  public async interpretMealMessage(
    ctx: InterpretMessageContext,
  ): Promise<AIInterpretationResult> {
    const hasImages = Boolean(ctx.images && ctx.images.length > 0);
    const operation: "text" | "vision" = hasImages ? "vision" : "text";
    const primaryModel = hasImages ? this.config.visionModelId : this.config.textModelId;

    if (!this.config.apiKey.trim() || !primaryModel.trim()) {
      throw new AIServiceError(
        "PROVIDER_UNCONFIGURED",
        "ILMU API key or model ID is not configured yet.",
        false,
      );
    }

    const endpoint = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const contextJson = JSON.stringify({
      todayDate: ctx.todayDate,
      timezone: ctx.timezone,
      dailyTotals: ctx.dailyTotals,
      dailyGoal: ctx.dailyGoal,
      recentMeal: ctx.recentMeal,
      foodMemory: ctx.foodMemory.slice(0, 6),
      photoCount: ctx.images?.length ?? 0,
      message: ctx.userText || "(User uploaded meal photo without text caption)",
    });

    const userMessageContent = hasImages
      ? [
          { type: "text", text: contextJson },
          ...(ctx.images ?? []).map((img) => ({
            type: "image_url",
            image_url: { url: img.dataUrl },
          })),
        ]
      : contextJson;

    const maxAttempts = 1 + Math.max(0, Math.min(2, this.config.maxRetries));
    const modelSequence = this.selectModelSequence(hasImages);
    let lastError: AIServiceError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const modelId = modelSequence[Math.min(attempt - 1, modelSequence.length - 1)];
      const start = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

      try {
        const response = await this.fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.config.apiKey}`,
            "X-Correlation-Id": ctx.correlationId,
          },
          body: JSON.stringify({
            model: modelId,
            temperature: 0.1,
            max_tokens: hasImages ? 750 : 600,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userMessageContent },
            ],
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);
        const latencyMs = Date.now() - start;

        if (response.status === 429) {
          throw new AIServiceError(
            "RATE_LIMITED",
            "ILMU API rate limit reached. Please retry shortly or use manual logging.",
            true,
          );
        }

        if (!response.ok) {
          throw new AIServiceError(
            "UPSTREAM_ERROR",
            `ILMU API returned HTTP ${response.status}.`,
            response.status >= 500,
          );
        }

        const body = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
          };
        };
        const rawContent = body.choices?.[0]?.message?.content;
        if (!rawContent || typeof rawContent !== "string") {
          throw new AIServiceError(
            "MALFORMED_OUTPUT",
            "ILMU API returned an empty completion.",
            false,
          );
        }

        const parsedJson = extractJsonObject(rawContent);
        const validated = aiInterpretationSchema.safeParse(parsedJson);
        if (!validated.success) {
          throw new AIServiceError(
            "MALFORMED_OUTPUT",
            "ILMU API returned JSON that failed schema validation.",
            false,
          );
        }

        const usage = {
          promptTokens: body.usage?.prompt_tokens ?? 0,
          completionTokens: body.usage?.completion_tokens ?? 0,
          totalTokens:
            body.usage?.total_tokens ??
            (body.usage?.prompt_tokens ?? 0) + (body.usage?.completion_tokens ?? 0),
        };

        logEvent({
          level: "info",
          event: "ai.interpret.ok",
          correlationId: ctx.correlationId,
          provider: `ilmu:${modelId}`,
          durationMs: latencyMs,
          status: validated.data.intent,
        });

        return {
          interpretation: validated.data,
          modelId,
          operation,
          usage,
          latencyMs,
        };
      } catch (err) {
        clearTimeout(timer);

        const aiErr =
          err instanceof AIServiceError
            ? err
            : err instanceof Error && err.name === "AbortError"
              ? new AIServiceError(
                  "TIMEOUT",
                  "ILMU API request timed out. You can retry or log manually.",
                  true,
                )
              : new AIServiceError("UPSTREAM_ERROR", "Failed to reach ILMU API.", true);

        lastError = aiErr;
        logEvent({
          level: "warn",
          event: "ai.interpret.error",
          correlationId: ctx.correlationId,
          provider: `ilmu:${modelId}`,
          durationMs: Date.now() - start,
          errorCode: aiErr.code,
        });

        // Allow bounded retry on retryable errors, or single fallback switch if another model exists
        const hasFallbackModel = attempt < modelSequence.length;
        if ((!aiErr.retryable && !hasFallbackModel) || attempt >= maxAttempts) {
          throw aiErr;
        }
      }
    }

    throw lastError ?? new AIServiceError("UPSTREAM_ERROR", "ILMU request failed.");
  }
}
