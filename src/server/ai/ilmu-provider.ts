import { logEvent } from "@/server/logger";
import { AIServiceError, type AIProvider } from "./provider";
import {
  aiInterpretationSchema,
  type AIInterpretation,
  type InterpretMessageContext,
} from "./types";

export interface IlmuProviderConfig {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  timeoutMs: number;
  maxRetries: number;
  fetchImpl?: typeof fetch;
}

const SYSTEM_PROMPT = `You are FitLah's nutrition interpreter for everyday Malaysian and international meals.
You ONLY return a single valid JSON object matching the schema below. Never include markdown fences or extra prose outside JSON.

CRITICAL RULES:
1. You are an interpreter only. Do NOT assume permissions for other users.
2. Only use intent "log_meal" when the user clearly states they already ate/drank a meal.
3. Questions ("how many calories in...", "how much have I eaten?"), future plans ("thinking of eating...", "I will have..."), or greetings/chatter MUST use intent "question" or "chatter" (never "log_meal").
4. If the user is correcting their recent meal ("actually it was half rice", "change calories to 500"), use intent "correct_meal" with updated totals in "correction".
5. If there is a recent meal in an active merge window and the user is adding a detail to it ("with extra sambal", "plus teh o ais"), use intent "merge_detail" with the updated combined totals in "correction".
6. If the user asks to delete/remove their recent meal ("delete that", "remove last meal"), use intent "delete_meal".
7. Phrases like "for breakfast", "for lunch", "for dinner", "for nasi", "for yesterday", "for today" are NEVER person/recipient names. Leave recipientName null unless another person is explicitly named.
8. If the date is vague ("the other day", "sometime last week"), use intent "clarify" or set relativeDate to "ambiguous".
9. Keep replyText concise, friendly, and clear that nutrition values are estimates.

JSON Schema:
{
  "intent": "log_meal" | "correct_meal" | "merge_detail" | "delete_meal" | "question" | "chatter" | "clarify",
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
    "confidence": "high" | "medium" | "low"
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
    this.modelLabel = config.modelId ? `ILMU (${config.modelId})` : "ILMU (unconfigured)";
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public async interpretMealMessage(
    ctx: InterpretMessageContext,
  ): Promise<AIInterpretation> {
    if (!this.config.apiKey.trim() || !this.config.modelId.trim()) {
      throw new AIServiceError(
        "PROVIDER_UNCONFIGURED",
        "ILMU API key or model ID is not configured yet.",
        false,
      );
    }

    const endpoint = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const userPayload = JSON.stringify({
      todayDate: ctx.todayDate,
      timezone: ctx.timezone,
      dailyTotals: ctx.dailyTotals,
      dailyGoal: ctx.dailyGoal,
      recentMeal: ctx.recentMeal,
      message: ctx.userText,
    });

    const maxAttempts = 1 + Math.max(0, Math.min(2, this.config.maxRetries));
    let lastError: AIServiceError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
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
            model: this.config.modelId,
            temperature: 0.1,
            max_tokens: 700,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userPayload },
            ],
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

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

        logEvent({
          level: "info",
          event: "ai.interpret.ok",
          correlationId: ctx.correlationId,
          provider: "ilmu",
          durationMs: Date.now() - start,
          status: validated.data.intent,
        });

        return validated.data;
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
              : new AIServiceError(
                  "UPSTREAM_ERROR",
                  "Failed to reach ILMU API.",
                  true,
                );

        lastError = aiErr;
        logEvent({
          level: "warn",
          event: "ai.interpret.error",
          correlationId: ctx.correlationId,
          provider: "ilmu",
          durationMs: Date.now() - start,
          errorCode: aiErr.code,
        });

        if (!aiErr.retryable || attempt >= maxAttempts) {
          throw aiErr;
        }
      }
    }

    throw lastError ?? new AIServiceError("UPSTREAM_ERROR", "ILMU request failed.");
  }
}
