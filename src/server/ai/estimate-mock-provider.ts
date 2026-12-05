import { FOOD_CATALOG, type CatalogItem } from "./estimate-catalog";
import { withFibreFallback, type FoodEstimate } from "@/shared/estimate";
import type { EstimateResult } from "./estimate-provider";

interface CatalogItemWithFibre extends CatalogItem {}

/**
 * Deterministic, quota-free mock estimator for CI tests and offline
 * development, clearly labeled "Demo Estimator (Offline Mock)" in the UI.
 * Shares the Malaysian + South Asian catalog used by the competition edition.
 */
export class MockEstimateProvider {
  public readonly name = "mock" as const;
  public readonly modelLabel = "Demo Estimator (Offline Mock)";

  public async estimateFromMessage(params: {
    text: string;
    images?: Array<{ dataUrl: string }>;
    timezone: string;
    todayDate: string;
    recentEstimate: FoodEstimate | null;
    correlationId: string;
  }): Promise<EstimateResult> {
    const raw = params.text.trim();
    const lower = raw.toLowerCase();
    const hasImages = Boolean(params.images && params.images.length > 0);
    const photoCount = params.images?.length ?? 0;

    // Photos: estimate as a typical Malaysian mixed-rice plate
    if (hasImages) {
      const matched = matchCatalog(raw);
      const items = matched.length > 0 ? matched : [];
      const title =
        items.length > 0
          ? items.map((i) => i.name).join(" + ")
          : photoCount > 1
            ? "Mixed Malaysian Meal"
            : "Nasi Campur Plate";
      const totals = sumItems(items.length > 0 ? items : [PLACEHOLDER_PLATE]);
      const confidence: "medium" | "low" = matched.length > 0 ? "medium" : "low";
      return {
        kind: "estimate",
        replyText:
          matched.length > 0
            ? `Recognized ${title} (~${totals.calories} kcal, ${totals.proteinG}g protein, ${totals.fibreG}g fibre). Estimates ±15–20% — adjust the portion below to match what you ate.`
            : `No dish name detected in the photo caption; estimating a typical nasi campur plate (~${totals.calories} kcal). Estimates ±20–25% — adjust portion below or describe the meal in text.`,
        estimate: withFibreFallback({
          title,
          mealType: null,
          items: (items.length > 0 ? items : [PLACEHOLDER_PLATE]).map(toItem),
          ...totals,
          confidence,
          uncertaintyNote:
            matched.length > 0
              ? "Photo estimate (±15–20%; portion & oil vary)"
              : "Rough photo estimate (±25%+; hidden oil & rice portion vary)",
        }),
        modelId: "mock-vision",
        operation: "vision",
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        latencyMs: 1,
      };
    }

    // Corrections on recent estimate ("actually half rice", "change to 500 kcal")
    if (params.recentEstimate) {
      const correction = matchCorrection(lower, params.recentEstimate);
      if (correction) return correction;
    }

    // Chat / clarification guards (never invent food)
    if (isChatterOrGreeting(lower)) {
      return {
        kind: "chat",
        replyText:
          "Hello! Describe any Malaysian or South Asian meal (or upload a photo) and I'll estimate calories, protein, carbs, fat and fibre. Nothing is saved or tracked.",
        estimate: null,
        modelId: "mock-text",
        operation: "text",
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        latencyMs: 1,
      };
    }

    // Question or meal description -> estimate
    const matched = matchCatalog(raw);
    if (matched.length === 0) {
      return {
        kind: "clarify",
        replyText:
          "I couldn't identify a dish in that. Try naming the dish (e.g. 'nasi lemak with fried chicken') or uploading a photo. Nothing is saved.",
        estimate: null,
        modelId: "mock-text",
        operation: "text",
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        latencyMs: 1,
      };
    }

    const totals = sumItems(matched);
    const title = matched.map((i) => i.name).join(" + ");
    return {
      kind: "estimate",
      replyText: `${title}: ~${totals.calories} kcal, ${totals.proteinG}g protein, ${totals.carbsG}g carbs, ${totals.fatG}g fat, ${totals.fibreG}g fibre. Estimates ±15–20% — adjust portion below. Nothing is saved.`,
      estimate: withFibreFallback({
        title,
        mealType: detectMealType(lower),
        items: matched.map(toItem),
        ...totals,
        confidence: matched.length > 0 ? "medium" : "low",
        uncertaintyNote: "Estimate (±15–20%; oil & portion size vary)",
      }),
      modelId: "mock-text",
      operation: "text",
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      latencyMs: 1,
    };
  }
}

const PLACEHOLDER_PLATE = {
  keywords: [],
  name: "Nasi Campur Plate",
  portion: "1 plate",
  calories: 540,
  proteinG: 28,
  carbsG: 64,
  fatG: 19,
  fibreG: 3,
};

function matchCatalog(text: string): CatalogItemWithFibre[] {
  const lower = text.toLowerCase();
  const halfRice = /\bhalf\s+rice|separuh\s+nasi\b/i.test(lower);
  const matched: CatalogItemWithFibre[] = [];
  for (const entry of FOOD_CATALOG) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      const isRiceDish =
        entry.name.toLowerCase().includes("nasi") ||
        entry.name.toLowerCase().includes("rice");
      const scale = halfRice && isRiceDish ? 0.72 : 1;
      matched.push({
        ...entry,
        calories: Math.round(entry.calories * scale),
        proteinG: Math.round(entry.proteinG * scale * 10) / 10,
        carbsG: Math.round(entry.carbsG * scale * 10) / 10,
        fatG: Math.round(entry.fatG * scale * 10) / 10,
        fibreG: Math.round(entry.fibreG * scale * 10) / 10,
        name: halfRice && isRiceDish ? `${entry.name} (half rice)` : entry.name,
        portion: halfRice && isRiceDish ? "half rice" : entry.portion,
      });
    }
  }
  return matched;
}

function sumItems(items: Array<{ calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number }>) {
  return {
    calories: items.reduce((a, i) => a + i.calories, 0),
    proteinG: Math.round(items.reduce((a, i) => a + i.proteinG, 0) * 10) / 10,
    carbsG: Math.round(items.reduce((a, i) => a + i.carbsG, 0) * 10) / 10,
    fatG: Math.round(items.reduce((a, i) => a + i.fatG, 0) * 10) / 10,
    fibreG: Math.round(items.reduce((a, i) => a + i.fibreG, 0) * 10) / 10,
  };
}

function toItem(item: CatalogItemWithFibre) {
  return {
    name: item.name,
    portion: item.portion,
    calories: item.calories,
    proteinG: item.proteinG,
    carbsG: item.carbsG,
    fatG: item.fatG,
    fibreG: item.fibreG,
  };
}

function detectMealType(lower: string): string | null {
  if (/\bbreakfast|sarapan\b/.test(lower)) return "breakfast";
  if (/\blunch|makan tengahari\b/.test(lower)) return "lunch";
  if (/\bdinner|supper|makan malam\b/.test(lower)) return "dinner";
  if (/\bsnack|teatime\b/.test(lower)) return "snack";
  return null;
}

function isChatterOrGreeting(lower: string) {
  return /^(hi|hello|hey|yo|thanks|thank you|ok|okay|nice|cool|good morning|good night|test)[\s!.?]*$/i.test(
    lower,
  );
}

function matchCorrection(
  lower: string,
  recent: FoodEstimate,
): EstimateResult | null {
  const isCorrection =
    /\b(actually|correction|change|update|edit|fix|instead|make it|was half rice|no sugar|less rice)\b/i.test(
      lower,
    );
  if (!isCorrection) return null;

  const explicitKcal =
    lower.match(/\b(\d{2,4})\s*(?:kcal|cal|calories)\b/i) ??
    lower.match(/\b(?:kcal|cal|calories)\s*(?:to|is|=|:|at)?\s*(\d{2,4})\b/i);
  if (explicitKcal) {
    const kcal = Number.parseInt(explicitKcal[1], 10);
    return {
      kind: "estimate",
      replyText: `Corrected to ${kcal} kcal. Nothing is saved — adjust further below.`,
      estimate: { ...recent, calories: kcal, confidence: "user_exact", uncertaintyNote: "User-refined value" },
      modelId: "mock-text",
      operation: "text",
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      latencyMs: 1,
    };
  }

  if (/\bhalf\s+rice|less\s+rice\b/i.test(lower)) {
    const reducedCalories = Math.max(120, Math.round(recent.calories * 0.78));
    const reducedCarbs = Math.max(10, Math.round(recent.carbsG * 0.65));
    const reducedFibre = Math.max(0.5, Math.round(recent.fibreG * 0.7 * 10) / 10);
    return {
      kind: "estimate",
      replyText: `Adjusted to half rice: ~${reducedCalories} kcal, ${reducedCarbs}g carbs. Nothing is saved.`,
      estimate: {
        ...recent,
        title: recent.title.includes("half rice") ? recent.title : `${recent.title} (half rice)`,
        calories: reducedCalories,
        carbsG: reducedCarbs,
        fibreG: reducedFibre,
        confidence: "medium",
        uncertaintyNote: "Estimate (±15%; adjusted for half rice)",
      },
      modelId: "mock-text",
      operation: "text",
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      latencyMs: 1,
    };
  }

  return null;
}
