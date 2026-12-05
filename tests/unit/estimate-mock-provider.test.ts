import { describe, expect, it } from "vitest";
import { MockEstimateProvider } from "@/server/ai/estimate-mock-provider";

const base = {
  timezone: "Asia/Kuala_Lumpur",
  todayDate: "2026-12-05",
  recentEstimate: null,
  correlationId: "corr-test-1234",
};

describe("MockEstimateProvider (competition edition, quota-free)", () => {
  it("estimates a Malaysian meal with all five macros including fibre", async () => {
    const provider = new MockEstimateProvider();
    const result = await provider.estimateFromMessage({
      ...base,
      text: "nasi lemak with fried chicken",
    });

    expect(result.kind).toBe("estimate");
    expect(result.estimate).not.toBeNull();
    expect(result.estimate!.calories).toBe(840); // 560 + 280
    expect(result.estimate!.items).toHaveLength(2);
    expect(result.estimate!.fibreG).toBeGreaterThan(0);
    expect(result.estimate!.proteinG).toBeGreaterThan(0);
    expect(result.estimate!.uncertaintyNote).toBeTruthy();
  });

  it("recognizes South Asian dishes (briyani, chapati, dhal)", async () => {
    const provider = new MockEstimateProvider();
    const result = await provider.estimateFromMessage({
      ...base,
      text: "2 chapati with dhal",
    });

    expect(result.kind).toBe("estimate");
    const names = result.estimate!.items.map((i) => i.name).join(" ");
    expect(names).toMatch(/chapati|dhal/i);
    expect(result.estimate!.fibreG).toBeGreaterThanOrEqual(5);
  });

  it("answers a question with an estimate, never logging anything", async () => {
    const provider = new MockEstimateProvider();
    const result = await provider.estimateFromMessage({
      ...base,
      text: "How many calories in chicken briyani?",
    });

    expect(result.kind).toBe("estimate");
    expect(result.estimate!.title).toMatch(/briyani/i);
    expect(result.replyText).toMatch(/briyani/i);
  });

  it("returns chat for greetings and clarify for unrecognized text", async () => {
    const provider = new MockEstimateProvider();

    const greeting = await provider.estimateFromMessage({ ...base, text: "hello" });
    expect(greeting.kind).toBe("chat");
    expect(greeting.estimate).toBeNull();

    const unclear = await provider.estimateFromMessage({ ...base, text: "zzz unknown thing" });
    expect(unclear.kind).toBe("clarify");
    expect(unclear.estimate).toBeNull();
  });

  it("applies conversational corrections to a client-held estimate", async () => {
    const provider = new MockEstimateProvider();
    const recent = {
      title: "Nasi Lemak",
      mealType: "lunch",
      items: [],
      calories: 560,
      proteinG: 16,
      carbsG: 72,
      fatG: 23,
      fibreG: 3.5,
      confidence: "medium" as const,
      uncertaintyNote: null,
    };

    const corrected = await provider.estimateFromMessage({
      ...base,
      text: "actually change calories to 500",
      recentEstimate: recent,
    });
    expect(corrected.kind).toBe("estimate");
    expect(corrected.estimate!.calories).toBe(500);
    expect(corrected.estimate!.confidence).toBe("user_exact");

    const halfRice = await provider.estimateFromMessage({
      ...base,
      text: "actually it was half rice",
      recentEstimate: recent,
    });
    expect(halfRice.estimate!.calories).toBeLessThan(recent.calories);
    expect(halfRice.estimate!.carbsG).toBeLessThan(recent.carbsG);
  });

  it("handles photos with a reasonable plate estimate and low confidence", async () => {
    const provider = new MockEstimateProvider();
    const TINY_PNG =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const result = await provider.estimateFromMessage({
      ...base,
      text: "",
      images: [{ dataUrl: TINY_PNG }],
    });

    expect(result.kind).toBe("estimate");
    expect(result.operation).toBe("vision");
    expect(result.estimate!.calories).toBeGreaterThan(300);
    expect(["low", "medium"]).toContain(result.estimate!.confidence);
  });
});
