/**
 * Stateless food estimate domain (competition edition).
 *
 * Pure, deterministic math shared between client and server:
 * - Macro rounding & normalization (calories, protein, carbs, fat, FIBRE)
 * - Interactive portion scaling
 * - Shared meal portion splitting
 * - Conversational correction merging (applied to client-held state only)
 *
 * Nothing here touches a database or persists anything.
 */

export const MACRO_KEYS = [
  "calories",
  "proteinG",
  "carbsG",
  "fatG",
  "fibreG",
] as const;

export type MacroKey = (typeof MACRO_KEYS)[number];

export interface FoodEstimate {
  title: string;
  mealType: string | null;
  items: Array<{
    name: string;
    portion: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
  }>;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  confidence: "high" | "medium" | "low" | "user_exact";
  uncertaintyNote: string | null;
}

export interface EstimateCorrection {
  title?: string;
  mealType?: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fibreG?: number;
  confidence?: "high" | "medium" | "low";
  uncertaintyNote?: string | null;
}

export function roundMacros(value: number): number {
  return Math.round(value * 10) / 10;
}

export function normalizeEstimate(raw: {
  title: string;
  mealType?: string | null;
  items?: Array<{
    name: string;
    portion?: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fibreG: number;
  }>;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  confidence: string;
  uncertaintyNote?: string | null;
}): FoodEstimate {
  const clamp = (n: number, max: number) =>
    Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0));

  return {
    title: raw.title.slice(0, 160),
    mealType: raw.mealType ?? null,
    items: (raw.items ?? []).slice(0, 15).map((i) => ({
      name: i.name.slice(0, 120),
      portion: (i.portion ?? "1 serving").slice(0, 80),
      calories: Math.round(clamp(i.calories, 10000)),
      proteinG: roundMacros(clamp(i.proteinG, 500)),
      carbsG: roundMacros(clamp(i.carbsG, 1000)),
      fatG: roundMacros(clamp(i.fatG, 500)),
      fibreG: roundMacros(clamp(i.fibreG, 200)),
    })),
    calories: Math.round(clamp(raw.calories, 10000)),
    proteinG: roundMacros(clamp(raw.proteinG, 500)),
    carbsG: roundMacros(clamp(raw.carbsG, 1000)),
    fatG: roundMacros(clamp(raw.fatG, 500)),
    fibreG: roundMacros(clamp(raw.fibreG, 200)),
    confidence: (
      ["high", "medium", "low", "user_exact"] as const
    ).includes(raw.confidence as FoodEstimate["confidence"])
      ? (raw.confidence as FoodEstimate["confidence"])
      : "medium",
    uncertaintyNote: raw.uncertaintyNote?.slice(0, 240) ?? null,
  };
}

/**
 * Scale an estimate by a portion ratio (e.g. 0.5 for half portion,
 * 1.5 for "extra rice"). Titles get a short portion label so the
 * adjustment is always visible, never silent.
 */
export function scaleEstimateByPortion(
  estimate: FoodEstimate,
  ratio: number,
  label: string,
): FoodEstimate {
  const safeRatio = Math.min(5, Math.max(0.05, ratio));
  return normalizeEstimate({
    ...estimate,
    title: `${estimate.title} (${label})`.slice(0, 160),
    items: estimate.items.map((i) => ({
      ...i,
      calories: Math.round(i.calories * safeRatio),
      proteinG: i.proteinG * safeRatio,
      carbsG: i.carbsG * safeRatio,
      fatG: i.fatG * safeRatio,
      fibreG: i.fibreG * safeRatio,
    })),
    calories: Math.round(estimate.calories * safeRatio),
    proteinG: estimate.proteinG * safeRatio,
    carbsG: estimate.carbsG * safeRatio,
    fatG: estimate.fatG * safeRatio,
    fibreG: estimate.fibreG * safeRatio,
    confidence: estimate.confidence === "user_exact" ? "user_exact" : "medium",
    uncertaintyNote:
      estimate.uncertaintyNote ??
      "Estimate (±15–20%; adjust portion to match your serving)",
  });
}

export interface PortionSplit {
  label: string;
  ratio: number;
  estimate: FoodEstimate;
}

/**
 * Split a shared meal into two named portions by ratio (ratios must sum to 1).
 * Deterministic math only — no AI call, no persistence.
 */
export function splitSharedMeal(
  estimate: FoodEstimate,
  split: {
    firstLabel: string;
    secondLabel: string;
    firstRatio: number;
    secondRatio: number;
  },
): { first: PortionSplit; second: PortionSplit } {
  const total = Math.max(0.01, split.firstRatio + split.secondRatio);
  const firstRatio = Math.min(0.95, Math.max(0.05, split.firstRatio / total));
  const secondRatio = Math.min(0.95, Math.max(0.05, split.secondRatio / total));

  const scaleFor = (label: string, ratio: number): PortionSplit => ({
    label,
    ratio: Math.round(ratio * 100) / 100,
    estimate: normalizeEstimate({
      ...estimate,
      title: `${estimate.title} — ${label}`.slice(0, 160),
      items: estimate.items.map((i) => ({
        ...i,
        calories: Math.round(i.calories * ratio),
        proteinG: i.proteinG * ratio,
        carbsG: i.carbsG * ratio,
        fatG: i.fatG * ratio,
        fibreG: i.fibreG * ratio,
      })),
      calories: Math.round(estimate.calories * ratio),
      proteinG: estimate.proteinG * ratio,
      carbsG: estimate.carbsG * ratio,
      fatG: estimate.fatG * ratio,
      fibreG: estimate.fibreG * ratio,
    }),
  });

  return {
    first: scaleFor(split.firstLabel, firstRatio),
    second: scaleFor(split.secondLabel, secondRatio),
  };
}

/**
 * Apply a conversational correction to a client-held estimate.
 * Only provided fields change; everything else is preserved.
 */
export function applyEstimateCorrection(
  current: FoodEstimate,
  correction: EstimateCorrection,
): FoodEstimate {
  return normalizeEstimate({
    ...current,
    title: correction.title ?? current.title,
    mealType: correction.mealType ?? current.mealType,
    calories: correction.calories ?? current.calories,
    proteinG: correction.proteinG ?? current.proteinG,
    carbsG: correction.carbsG ?? current.carbsG,
    fatG: correction.fatG ?? current.fatG,
    fibreG: correction.fibreG ?? current.fibreG,
    confidence: correction.confidence ?? "high",
    uncertaintyNote:
      correction.uncertaintyNote === undefined
        ? current.uncertaintyNote
        : correction.uncertaintyNote,
  });
}

/**
 * Deterministic fibre fallback hints for common Malaysian / South Asian
 * staples, used only when the AI model returns no fibre value. These are
 * coarse reference values (typical adult-portion fibre in grams), clearly
 * surfaced inside the estimate's uncertainty note.
 */
const FIBRE_HINTS: Array<{ keywords: string[]; fibrePerServing: number }> = [
  { keywords: ["nasi lemak", "brown rice"], fibrePerServing: 3.5 },
  { keywords: ["nasi", "rice"], fibrePerServing: 1.5 },
  { keywords: ["roti canai", "capati", "chapati", "naan", "paratha"], fibrePerServing: 2.5 },
  { keywords: ["dhal", "dal", "lentil"], fibrePerServing: 6 },
  { keywords: ["oats", "oatmeal"], fibrePerServing: 4 },
  { keywords: ["banana", "pisang"], fibrePerServing: 3.1 },
  { keywords: ["sayur", "vegetable", "salad", "pak choy", "kangkung", "spinach"], fibrePerServing: 2.5 },
  { keywords: ["kacang", "bean"], fibrePerServing: 5 },
  { keywords: ["mee", "noodle", "kuey teow", "kuetiau", "bihun", "vermicelli"], fibrePerServing: 2 },
  { keywords: ["wholemeal", "whole wheat", "wholegrain"], fibrePerServing: 4 },
];

export function fallbackFibreForTitle(title: string): number {
  const lower = title.toLowerCase();
  let best = 0;
  for (const hint of FIBRE_HINTS) {
    if (hint.keywords.some((kw) => lower.includes(kw))) {
      best = Math.max(best, hint.fibrePerServing);
    }
  }
  return best;
}

/**
 * Fill a zero/missing fibre value using deterministic hints.
 * Marks the estimate so fibre provenance stays honest.
 */
export function withFibreFallback(estimate: FoodEstimate): FoodEstimate {
  if (estimate.fibreG > 0) return estimate;
  const hinted = fallbackFibreForTitle(estimate.title) ||
    estimate.items.reduce((acc, i) => acc + (i.fibreG > 0 ? i.fibreG : fallbackFibreForTitle(i.name)), 0);
  if (hinted <= 0) return estimate;
  return {
    ...estimate,
    fibreG: roundMacros(hinted),
    uncertaintyNote: estimate.uncertaintyNote
      ? `${estimate.uncertaintyNote} Fibre is a coarse reference value.`
      : "Fibre is a coarse reference value.",
  };
}

/**
 * Sum item-level fibre for display when the top-level estimate lacks it.
 */
export function sumItemFibre(estimate: FoodEstimate): number {
  return roundMacros(
    estimate.items.reduce((acc, i) => acc + (i.fibreG ?? 0), 0),
  );
}
