import { z } from "zod";
import { getEnv } from "@/server/env";
import { logEvent } from "@/server/logger";
import { AIServiceError } from "./provider";
import type { MockEstimateProvider as MockEstimateProviderType } from "./estimate-mock-provider";
import { foodEstimateSchema, type FoodEstimatePayload } from "@/shared/estimate-schema";
import { withFibreFallback, type FoodEstimate } from "@/shared/estimate";

export type EstimateProvider = IlmuEstimateProvider | MockEstimateProviderType;

export interface IlmuEstimateProviderConfig {
  baseUrl: string;
  apiKey: string;
  textModelId: string;
  visionModelId: string;
  fallbackModelId?: string;
  timeoutMs: number;
  maxRetries: number;
  fetchImpl?: typeof fetch;
}

const ESTIMATE_SYSTEM_PROMPT = `You are FitLah's nutrition estimator for Malaysian and South Asian food.

TASK: Given a food description or meal photo, return nutrition ESTIMATES. Return a single valid JSON object only. No markdown fences, no prose outside JSON.

FOOD KNOWLEDGE PRIORITIES (recognize and estimate these accurately, with standard hawker/mamak/home portions):
- Malaysian: nasi lemak, nasi campur / mixed rice, char kuey teow, mee goreng, laksa (asam/curry), roti canai, nasi ayam (chicken rice), satay, rendang, kuih, cendol, ais kacang, ABC, teh tarik, teh o ais, kopi o, milo ais, maggie goreng, nasi goreng, mee rebus, wantan mee, popiah, Yong tau foo.
- South Asian: chapati/capati, naan, paratha, idli, dosa/thosai, string hoppers (idiyappam), pittu, appam, kottu roti, briyani/biriyani, dhal/dal curry, sambar, thali meals, paneer dishes, fish/chicken/mutton curry, kotthu, pani puri, samosa, vadai, biryani accompaniments.
- Regional crossovers (Singapore, Indonesia, Thailand) also welcome.

OUTPUT RULES:
1. ALWAYS estimate fibreG using food composition knowledge (vegetables, dhal, whole grains, fruit). Return 0 only if the food genuinely has almost no fibre (e.g. plain teh tarik).
2. Set "confidence": "high" only when portion identity is clear AND macros are well known; "medium" for typical hawker portions; "low" when guessing portion size or unfamiliar dish.
3. "uncertaintyNote" (REQUIRED, 1-2 sentences): name the biggest source of error (portion size, oil amount, coconut milk, hidden sugar, photo angle).
4. When the meal has distinct components (rice + chicken + sambal), fill the "items" array, estimating each separately so item totals match overall totals.
5. If the input is a question (e.g. "how many calories in roti canai?"), still return the best estimate in "estimate" and answer concisely in replyText.
6. If the input is a greeting or small talk, return "kind": "chat" with a friendly replyText and "estimate": null. If it is too ambiguous to estimate, return "kind": "clarify" and ask what food they mean. NEVER invent food that is not described or visible.
7. If a photo is unclear, estimate from what IS visible, set confidence "low", and say so in the uncertaintyNote.

JSON schema (exact):
{
  "kind": "estimate" | "chat" | "clarify",
  "replyText": string,
  "estimate": {
    "title": string,
    "mealType": "breakfast" | "lunch" | "dinner" | "snack" | null,
    "items": [{ "name": string, "portion": string, "calories": integer, "proteinG": number, "carbsG": number, "fatG": number, "fibreG": number }],
    "calories": integer,
    "proteinG": number,
    "carbsG": number,
    "fatG": number,
    "fibreG": number,
    "confidence": "high" | "medium" | "low",
    "uncertaintyNote": string
  } | null
}`;

const estimateResultSchema = z.object({
  kind: z.enum(["estimate", "chat", "clarify"]).default("estimate"),
  replyText: z.string().trim().min(1).max(1000),
  estimate: foodEstimateSchema.nullable().optional(),
});

export interface EstimateResult {
  kind: "estimate" | "chat" | "clarify";
  replyText: string;
  estimate: FoodEstimate | null;
  modelId: string;
  operation: "text" | "vision";
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs: number;
}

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

function toAiError(err: unknown): AIServiceError {
  if (err instanceof AIServiceError) return err;
  if (err instanceof Error && err.name === "AbortError") {
    return new AIServiceError("TIMEOUT", "ILMU API request timed out.", true);
  }
  return new AIServiceError("UPSTREAM_ERROR", "Failed to reach ILMU API.", true);
}

function toEstimate(payload: FoodEstimatePayload): FoodEstimate {
  return {
    title: payload.title,
    mealType: payload.mealType ?? null,
    items: payload.items.map((i) => ({
      name: i.name,
      portion: i.portion,
      calories: i.calories,
      proteinG: i.proteinG,
      carbsG: i.carbsG,
      fatG: i.fatG,
      fibreG: i.fibreG,
    })),
    calories: payload.calories,
    proteinG: payload.proteinG,
    carbsG: payload.carbsG,
    fatG: payload.fatG,
    fibreG: payload.fibreG,
    confidence: payload.confidence,
    uncertaintyNote: payload.uncertaintyNote ?? null,
  };
}

/**
 * Live ILMU-powered food estimator for the privacy-first competition edition.
 * Reuses the verified transport pattern from IlmuProvider (model routing,
 * bounded retries, timeout, JSON extraction, schema validation) but with a
 * fibre-aware Malaysian/South Asian estimate prompt. Fully stateless.
 */
export class IlmuEstimateProvider {
  public readonly name = "ilmu" as const;
  public readonly modelLabel: string;
  private readonly config: IlmuEstimateProviderConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(config: IlmuEstimateProviderConfig) {
    this.config = config;
    this.modelLabel = `ILMU (${config.textModelId} + ${config.visionModelId})`;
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

  public async estimateFromMessage(params: {
    text: string;
    images?: Array<{ dataUrl: string }>;
    timezone: string;
    todayDate: string;
    recentEstimate: FoodEstimate | null;
    correlationId: string;
  }): Promise<EstimateResult> {
    const hasImages = Boolean(params.images && params.images.length > 0);
    const operation: "text" | "vision" = hasImages ? "vision" : "text";

    if (!this.config.apiKey.trim() || !this.config.textModelId.trim()) {
      throw new AIServiceError(
        "PROVIDER_UNCONFIGURED",
        "ILMU API key or model ID is not configured yet.",
        false,
      );
    }

    const endpoint = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

    const contextJson = JSON.stringify({
      todayDate: params.todayDate,
      timezone: params.timezone,
      recentEstimate: params.recentEstimate
        ? {
            title: params.recentEstimate.title,
            calories: params.recentEstimate.calories,
            proteinG: params.recentEstimate.proteinG,
          }
        : null,
      photoCount: params.images?.length ?? 0,
      message: params.text || "(User uploaded a meal photo without text caption)",
    });

    const userMessageContent = hasImages
      ? [
          { type: "text", text: contextJson },
          ...(params.images ?? []).map((img) => ({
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
            "X-Correlation-Id": params.correlationId,
          },
          body: JSON.stringify({
            model: modelId,
            temperature: 0.1,
            max_tokens: hasImages ? 750 : 600,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: ESTIMATE_SYSTEM_PROMPT },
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
            "ILMU API rate limit reached. Please retry shortly.",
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
        const validated = estimateResultSchema.safeParse(parsedJson);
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
          event: "ai.estimate.ok",
          correlationId: params.correlationId,
          provider: `ilmu:${modelId}`,
          durationMs: latencyMs,
          status: validated.data.kind,
        });

        return {
          kind: validated.data.kind,
          replyText: validated.data.replyText,
          estimate: validated.data.estimate
            ? withFibreFallback(toEstimate(validated.data.estimate))
            : null,
          modelId,
          operation,
          usage,
          latencyMs,
        };
      } catch (err) {
        clearTimeout(timer);
        const aiErr = toAiError(err);
        lastError = aiErr;
        logEvent({
          level: "warn",
          event: "ai.estimate.error",
          correlationId: params.correlationId,
          provider: `ilmu:${modelId}`,
          durationMs: Date.now() - start,
          errorCode: aiErr.code,
        });

        const hasFallbackModel = attempt < modelSequence.length;
        if ((!aiErr.retryable && !hasFallbackModel) || attempt >= maxAttempts) {
          throw aiErr;
        }
      }
    }

    throw lastError ?? new AIServiceError("UPSTREAM_ERROR", "ILMU request failed.");
  }
}

/**
 * Provider factory for the competition edition estimator.
 * Mirrors getActiveAIProvider() but returns the estimate-focused providers.
 */
export async function getActiveEstimateProvider(): Promise<EstimateProvider> {
  const env = getEnv();
  if (env.AI_PROVIDER === "ilmu") {
    return new IlmuEstimateProvider({
      baseUrl: env.ILMU_API_BASE_URL,
      apiKey: env.ILMU_API_KEY ?? "",
      textModelId: env.resolvedIlmuTextModel,
      visionModelId: env.resolvedIlmuVisionModel,
      fallbackModelId: env.resolvedIlmuFallbackModel,
      timeoutMs: env.ILMU_REQUEST_TIMEOUT_MS,
      maxRetries: env.ILMU_MAX_RETRIES,
    });
  }
  const { MockEstimateProvider } = await import("./estimate-mock-provider");
  return new MockEstimateProvider();
}
