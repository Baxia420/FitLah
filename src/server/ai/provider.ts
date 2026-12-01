import { getEnv } from "@/server/env";
import type { AIInterpretationResult, InterpretMessageContext } from "./types";

export type AIServiceErrorCode =
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "MALFORMED_OUTPUT"
  | "PROVIDER_UNCONFIGURED"
  | "BUDGET_EXCEEDED"
  | "UPSTREAM_ERROR";

export class AIServiceError extends Error {
  public readonly code: AIServiceErrorCode;
  public readonly retryable: boolean;

  constructor(code: AIServiceErrorCode, message: string, retryable = false) {
    super(message);
    this.name = "AIServiceError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface AIProvider {
  readonly name: "ilmu" | "mock";
  readonly modelLabel: string;
  interpretMealMessage(ctx: InterpretMessageContext): Promise<AIInterpretationResult>;
}

export async function getActiveAIProvider(): Promise<AIProvider> {
  const env = getEnv();
  if (env.AI_PROVIDER === "ilmu") {
    const { IlmuProvider } = await import("./ilmu-provider");
    return new IlmuProvider({
      baseUrl: env.ILMU_API_BASE_URL,
      apiKey: env.ILMU_API_KEY ?? "",
      textModelId: env.resolvedIlmuTextModel,
      visionModelId: env.resolvedIlmuVisionModel,
      fallbackModelId: env.resolvedIlmuFallbackModel,
      timeoutMs: env.ILMU_REQUEST_TIMEOUT_MS,
      maxRetries: env.ILMU_MAX_RETRIES,
    });
  }
  const { MockAIProvider } = await import("./mock-provider");
  return new MockAIProvider();
}
