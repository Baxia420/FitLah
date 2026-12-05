import { describe, expect, it } from "vitest";
import {
  applyEstimateCorrection,
  normalizeEstimate,
  scaleEstimateByPortion,
  splitSharedMeal,
  withFibreFallback,
} from "@/shared/estimate";

const BASE = {
  title: "Nasi Lemak",
  mealType: "lunch",
  items: [
    {
      name: "Nasi lemak",
      portion: "1 plate",
      calories: 560,
      proteinG: 16,
      carbsG: 72,
      fatG: 23,
      fibreG: 3.5,
    },
  ],
  calories: 560,
  proteinG: 16,
  carbsG: 72,
  fatG: 23,
  fibreG: 3.5,
  confidence: "medium" as const,
  uncertaintyNote: "Estimate (±15–20%)",
};

describe("competition edition estimate math", () => {
  it("normalizes and clamps out-of-range values", () => {
    const normalized = normalizeEstimate({
      ...BASE,
      calories: 99999,
      proteinG: -5,
      fibreG: NaN,
    });
    expect(normalized.calories).toBe(10000);
    expect(normalized.proteinG).toBe(0);
    expect(normalized.fibreG).toBe(0);
  });

  it("scales macros by portion ratio and labels the title", () => {
    const half = scaleEstimateByPortion(normalizeEstimate(BASE), 0.5, "half portion");
    expect(half.calories).toBe(280);
    expect(half.proteinG).toBe(8);
    expect(half.fibreG).toBe(1.8);
    expect(half.title).toContain("half portion");
    expect(half.items[0]?.calories).toBe(280);
  });

  it("splits a shared meal into two deterministic portions summing to the total", () => {
    const est = normalizeEstimate(BASE);
    const { first, second } = splitSharedMeal(est, {
      firstLabel: "Aiman",
      secondLabel: "Sarah",
      firstRatio: 60,
      secondRatio: 40,
    });
    expect(first.ratio).toBe(0.6);
    expect(second.ratio).toBe(0.4);
    expect(first.estimate.calories).toBe(336);
    expect(second.estimate.calories).toBe(224);
    expect(first.estimate.calories + second.estimate.calories).toBe(est.calories);
    expect(first.estimate.proteinG + second.estimate.proteinG).toBeCloseTo(est.proteinG, 1);
    expect(first.estimate.fibreG + second.estimate.fibreG).toBeCloseTo(est.fibreG, 1);
    expect(first.estimate.title).toContain("Aiman");
    expect(second.estimate.title).toContain("Sarah");
  });

  it("clamps a one-sided split so nobody gets 0% or 100%", () => {
    const est = normalizeEstimate(BASE);
    const { first, second } = splitSharedMeal(est, {
      firstLabel: "A",
      secondLabel: "B",
      firstRatio: 100,
      secondRatio: 0,
    });
    expect(first.ratio).toBeLessThanOrEqual(0.95);
    expect(second.ratio).toBeGreaterThanOrEqual(0.05);
  });

  it("applies only the corrected fields and marks user-refined values", () => {
    const est = normalizeEstimate(BASE);
    const corrected = applyEstimateCorrection(est, { calories: 500, fibreG: 5 });
    expect(corrected.calories).toBe(500);
    expect(corrected.fibreG).toBe(5);
    expect(corrected.proteinG).toBe(est.proteinG); // untouched
    expect(corrected.confidence).toBe("high");
  });

  it("fills missing fibre with deterministic hints and says so", () => {
    const est = normalizeEstimate({ ...BASE, fibreG: 0, items: [] });
    const filled = withFibreFallback(est);
    expect(filled.fibreG).toBeGreaterThan(0);
    expect(filled.uncertaintyNote).toMatch(/fibre/i);
  });
});
