import { describe, expect, it, vi } from "vitest";
import { IlmuEstimateProvider } from "@/server/ai/estimate-provider";
import { AIServiceError } from "@/server/ai/provider";
import type { FoodEstimate } from "@/shared/estimate";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const recentEstimate: FoodEstimate | null = null;

const VALID_ESTIMATE_RESPONSE = {
  kind: "estimate",
  replyText: "Nasi Lemak: ~560 kcal with fibre estimate.",
  estimate: {
    title: "Nasi Lemak",
    mealType: "lunch",
    items: [
      {
        name: "Nasi lemak (rice, sambal, anchovies)",
        portion: "1 plate",
        calories: 480,
        proteinG: 13,
        carbsG: 62,
        fatG: 18,
        fibreG: 3.2,
      },
      {
        name: "Fried chicken",
        portion: "1 piece",
        calories: 280,
        proteinG: 24,
        carbsG: 8,
        fatG: 17,
        fibreG: 0.8,
      },
    ],
    calories: 760,
    proteinG: 37,
    carbsG: 70,
    fatG: 35,
    fibreG: 4,
    confidence: "medium",
    uncertaintyNote: "Portion size and oil vary (±15-20%)",
  },
};

function mockFetchOk(payload: unknown, seen: string[] = []) {
  const body = {
    choices: [{ message: { content: JSON.stringify(payload) } }],
    usage: { prompt_tokens: 120, completion_tokens: 95, total_tokens: 215 },
  };
  return vi.fn().mockImplementation((_url: string, init: RequestInit) => {
    const parsed = JSON.parse(String(init.body)) as { model: string };
    seen.push(parsed.model);
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });
}

const baseParams = {
  text: "nasi lemak with fried chicken",
  timezone: "Asia/Kuala_Lumpur",
  todayDate: "2026-12-05",
  recentEstimate,
  correlationId: "corr-test-1234",
};

function makeProvider(fetchImpl: typeof fetch, opts?: { maxRetries?: number }) {
  return new IlmuEstimateProvider({
    baseUrl: "https://api.ilmu.ai/v1",
    apiKey: "test-key",
    textModelId: "ilmu-mini-v3.3",
    visionModelId: "ilmu-vision-v1.3",
    fallbackModelId: "ilmu-glm-5.3-flash",
    timeoutMs: 2000,
    maxRetries: opts?.maxRetries ?? 1,
    fetchImpl,
  });
}

describe("IlmuEstimateProvider (competition edition live API shape)", () => {
  it("routes text to ilmu-mini-v3.3 and returns a fibre-inclusive estimate", async () => {
    const seen: string[] = [];
    const provider = makeProvider(mockFetchOk(VALID_ESTIMATE_RESPONSE, seen) as unknown as typeof fetch);

    const result = await provider.estimateFromMessage(baseParams);
    expect(result.modelId).toBe("ilmu-mini-v3.3");
    expect(result.operation).toBe("text");
    expect(result.kind).toBe("estimate");
    expect(result.estimate!.fibreG).toBe(4);
    expect(result.estimate!.items).toHaveLength(2);
    expect(seen).toEqual(["ilmu-mini-v3.3"]);
  });

  it("routes photos to ilmu-vision-v1.3", async () => {
    const seen: string[] = [];
    const provider = makeProvider(mockFetchOk(VALID_ESTIMATE_RESPONSE, seen) as unknown as typeof fetch);

    const result = await provider.estimateFromMessage({
      ...baseParams,
      text: "",
      images: [{ dataUrl: TINY_PNG }],
    });
    expect(result.modelId).toBe("ilmu-vision-v1.3");
    expect(result.operation).toBe("vision");
    expect(seen).toEqual(["ilmu-vision-v1.3"]);
  });

  it("fills missing fibre deterministically when the model returns 0", async () => {
    const noFibre = {
      ...VALID_ESTIMATE_RESPONSE,
      estimate: { ...VALID_ESTIMATE_RESPONSE.estimate, fibreG: 0 },
    };
    const provider = makeProvider(mockFetchOk(noFibre) as unknown as typeof fetch);

    const result = await provider.estimateFromMessage(baseParams);
    expect(result.estimate!.fibreG).toBeGreaterThan(0);
    expect(result.estimate!.uncertaintyNote).toMatch(/fibre/i);
  });

  it("falls back once to ilmu-glm-5.3-flash on a transient 503", async () => {
    const seen: string[] = [];
    const mockFetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const parsed = JSON.parse(String(init.body)) as { model: string };
      seen.push(parsed.model);
      if (seen.length === 1) {
        return Promise.resolve(new Response("temporarily unavailable", { status: 503 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify(VALID_ESTIMATE_RESPONSE) } }],
        }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    const provider = makeProvider(mockFetch as unknown as typeof fetch);

    const result = await provider.estimateFromMessage(baseParams);
    expect(result.modelId).toBe("ilmu-glm-5.3-flash");
    expect(seen).toEqual(["ilmu-mini-v3.3", "ilmu-glm-5.3-flash"]);
  });

  it("maps HTTP 429 to RATE_LIMITED and rejects after bounded retries", async () => {
    const mockFetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response("rate limited", { status: 429 })));
    const provider = makeProvider(mockFetch as unknown as typeof fetch);

    await expect(provider.estimateFromMessage(baseParams)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    // One invocation = primary attempt + single fallback attempt
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("fails cleanly without any network call when unconfigured", async () => {
    const mockFetch = vi.fn();
    const provider = new IlmuEstimateProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "",
      textModelId: "",
      visionModelId: "",
      timeoutMs: 2000,
      maxRetries: 1,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.estimateFromMessage(baseParams)).rejects.toMatchObject({
      code: "PROVIDER_UNCONFIGURED",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("maps malformed output to MALFORMED_OUTPUT without retry", async () => {
    // A Response body can only be consumed once, so create a fresh one per call
    const mockFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: "not json at all" } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    const provider = new IlmuEstimateProvider({
      baseUrl: "https://api.ilmu.ai/v1",
      apiKey: "test-key",
      textModelId: "ilmu-mini-v3.3",
      visionModelId: "ilmu-vision-v1.3",
      timeoutMs: 2000,
      maxRetries: 0,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(provider.estimateFromMessage(baseParams)).rejects.toBeInstanceOf(
      AIServiceError,
    );
    await expect(provider.estimateFromMessage(baseParams)).rejects.toMatchObject({
      code: "MALFORMED_OUTPUT",
    });
    expect(mockFetch).toHaveBeenCalledTimes(2); // once per call, no retries
  });
});
