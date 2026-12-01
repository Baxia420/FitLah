import { describe, expect, it, vi } from "vitest";
import { IlmuProvider } from "@/server/ai/ilmu-provider";
import { AIServiceError } from "@/server/ai/provider";
import type { InterpretMessageContext } from "@/server/ai/types";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const baseCtx: InterpretMessageContext = {
  userText: "I had nasi lemak for breakfast",
  todayDate: "2026-12-01",
  timezone: "Asia/Kuala_Lumpur",
  dailyTotals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, mealCount: 0 },
  dailyGoal: { calories: 2000, proteinG: 120 },
  recentMeal: null,
  foodMemory: [],
  correlationId: "corr-test-1234",
};

describe("IlmuProvider routing & resilience", () => {
  it("fails cleanly without network call when unconfigured", async () => {
    const mockFetch = vi.fn();
    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "",
      textModelId: "",
      visionModelId: "",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "PROVIDER_UNCONFIGURED",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("routes text to ilmu-mini-v3.3 and photos to ilmu-vision-v1.3 with usage tracking", async () => {
    const seenModels: string[] = [];
    const mockFetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const parsedBody = JSON.parse(String(init.body)) as {
        model: string;
        messages: Array<{ role: string; content: unknown }>;
      };
      seenModels.push(parsedBody.model);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: "log_meal",
                    replyText: "Logged Nasi Lemak (~560 kcal).",
                    recipientName: null,
                    meal: {
                      title: "Nasi Lemak",
                      mealType: "breakfast",
                      relativeDate: "today",
                      calories: 560,
                      proteinG: 16,
                      carbsG: 72,
                      fatG: 23,
                      confidence: "medium",
                      items: ["Nasi Lemak", { name: "Sambal" }],
                      isExplicitRepeat: false,
                    },
                  }),
                },
              },
            ],
            usage: {
              prompt_tokens: 120,
              completion_tokens: 95,
              total_tokens: 215,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      fallbackModelId: "ilmu-glm-5.3-flash",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const textRes = await provider.interpretMealMessage(baseCtx);
    expect(textRes.modelId).toBe("ilmu-mini-v3.3");
    expect(textRes.operation).toBe("text");
    expect(textRes.usage.totalTokens).toBe(215);
    expect(textRes.interpretation.meal?.items).toHaveLength(2);

    const visionRes = await provider.interpretMealMessage({
      ...baseCtx,
      images: [{ mimeType: "image/png", dataUrl: TINY_PNG, estimatedRawBytes: 70 }],
    });
    expect(visionRes.modelId).toBe("ilmu-vision-v1.3");
    expect(visionRes.operation).toBe("vision");
    expect(seenModels).toEqual(["ilmu-mini-v3.3", "ilmu-vision-v1.3"]);
  });

  it("falls back once to ilmu-glm-5.3-flash on transient 503", async () => {
    const seenModels: string[] = [];
    const mockFetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const parsedBody = JSON.parse(String(init.body)) as { model: string };
      seenModels.push(parsedBody.model);
      if (seenModels.length === 1) {
        return Promise.resolve(new Response("temporarily unavailable", { status: 503 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: "question",
                    replyText: "Roti canai is ~320 kcal.",
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 90, completion_tokens: 40, total_tokens: 130 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      fallbackModelId: "ilmu-glm-5.3-flash",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const res = await provider.interpretMealMessage(baseCtx);
    expect(res.modelId).toBe("ilmu-glm-5.3-flash");
    expect(seenModels).toEqual(["ilmu-mini-v3.3", "ilmu-glm-5.3-flash"]);
  });

  it("maps HTTP 429 to RATE_LIMITED and respects bounded retries", async () => {
    const mockFetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response("rate limited", { status: 429 })));

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      fallbackModelId: "ilmu-glm-5.3-flash",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toBeInstanceOf(
      AIServiceError,
    );
    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("maps malformed JSON output to MALFORMED_OUTPUT", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "not valid json at all" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      timeoutMs: 2000,
      maxRetries: 0,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "MALFORMED_OUTPUT",
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("maps AbortError to TIMEOUT", async () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    const mockFetch = vi.fn().mockRejectedValue(abortErr);

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      timeoutMs: 50,
      maxRetries: 0,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });
});
