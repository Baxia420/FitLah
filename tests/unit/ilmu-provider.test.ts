import { describe, expect, it, vi } from "vitest";
import { IlmuProvider } from "@/server/ai/ilmu-provider";
import { AIServiceError } from "@/server/ai/provider";
import type { InterpretMessageContext } from "@/server/ai/types";

const baseCtx: InterpretMessageContext = {
  userText: "I had nasi lemak for breakfast",
  todayDate: "2026-12-01",
  timezone: "Asia/Kuala_Lumpur",
  dailyTotals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, mealCount: 0 },
  dailyGoal: { calories: 2000, proteinG: 120 },
  recentMeal: null,
  correlationId: "corr-test-1234",
};

describe("IlmuProvider", () => {
  it("fails cleanly without network call when unconfigured", async () => {
    const mockFetch = vi.fn();
    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ytlailabs.com/v1",
      apiKey: "",
      modelId: "",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "PROVIDER_UNCONFIGURED",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("parses valid OpenAI-compatible JSON completion", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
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
                    items: [],
                    isExplicitRepeat: false,
                  },
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ytlailabs.com/v1",
      apiKey: "test-key",
      modelId: "ilmu-test",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const result = await provider.interpretMealMessage(baseCtx);
    expect(result.intent).toBe("log_meal");
    expect(result.meal?.calories).toBe(560);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("maps HTTP 429 to RATE_LIMITED and respects bounded retries", async () => {
    const mockFetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response("rate limited", { status: 429 })));

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ytlailabs.com/v1",
      apiKey: "test-key",
      modelId: "ilmu-test",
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
    // 2 calls per interpret (1 initial + 1 retry) x 2 assertions = 4
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("maps malformed JSON output to MALFORMED_OUTPUT without retrying", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "not valid json at all" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const provider = new IlmuProvider({
      baseUrl: "https://api.ilmu.ytlailabs.com/v1",
      apiKey: "test-key",
      modelId: "ilmu-test",
      timeoutMs: 2000,
      maxRetries: 1,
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
      baseUrl: "https://api.ilmu.ytlailabs.com/v1",
      apiKey: "test-key",
      modelId: "ilmu-test",
      timeoutMs: 50,
      maxRetries: 0,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.interpretMealMessage(baseCtx)).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });
});
