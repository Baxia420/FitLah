import type { MealItemRecord } from "@/server/db/schema";
import type { MealType } from "@/server/domain/meals-service";
import type { AIProvider } from "./provider";
import type { AIInterpretation, InterpretMessageContext } from "./types";

interface FoodCatalogItem {
  keywords: string[];
  name: string;
  portion: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const MALAYSIAN_FOOD_CATALOG: FoodCatalogItem[] = [
  {
    keywords: ["nasi lemak"],
    name: "Nasi Lemak",
    portion: "1 plate",
    calories: 560,
    proteinG: 16,
    carbsG: 72,
    fatG: 23,
  },
  {
    keywords: ["fried chicken", "ayam goreng"],
    name: "Ayam Goreng (Fried Chicken)",
    portion: "1 piece",
    calories: 280,
    proteinG: 24,
    carbsG: 8,
    fatG: 17,
  },
  {
    keywords: ["chicken rice", "nasi ayam"],
    name: "Chicken Rice (Nasi Ayam)",
    portion: "1 plate",
    calories: 580,
    proteinG: 34,
    carbsG: 70,
    fatG: 18,
  },
  {
    keywords: ["roti canai"],
    name: "Roti Canai with Dhal",
    portion: "1 piece",
    calories: 320,
    proteinG: 8,
    carbsG: 44,
    fatG: 12,
  },
  {
    keywords: ["teh tarik"],
    name: "Teh Tarik",
    portion: "1 glass",
    calories: 150,
    proteinG: 3,
    carbsG: 24,
    fatG: 4.5,
  },
  {
    keywords: ["kopi o kosong", "kopi o"],
    name: "Kopi O Kosong",
    portion: "1 cup",
    calories: 10,
    proteinG: 0,
    carbsG: 2,
    fatG: 0,
  },
  {
    keywords: ["teh o ais limau", "teh o ais", "teh o"],
    name: "Teh O Ais",
    portion: "1 glass",
    calories: 60,
    proteinG: 0,
    carbsG: 15,
    fatG: 0,
  },
  {
    keywords: ["milo ais", "milo"],
    name: "Milo Ais",
    portion: "1 glass",
    calories: 190,
    proteinG: 5,
    carbsG: 32,
    fatG: 5,
  },
  {
    keywords: ["char kuey teow", "kuey teow"],
    name: "Char Kuey Teow",
    portion: "1 plate",
    calories: 740,
    proteinG: 26,
    carbsG: 78,
    fatG: 36,
  },
  {
    keywords: ["mee goreng", "mi goreng", "maggi goreng"],
    name: "Mee Goreng Mamak",
    portion: "1 plate",
    calories: 660,
    proteinG: 20,
    carbsG: 82,
    fatG: 28,
  },
  {
    keywords: ["laksa"],
    name: "Asam Laksa",
    portion: "1 bowl",
    calories: 430,
    proteinG: 22,
    carbsG: 62,
    fatG: 10,
  },
  {
    keywords: ["boiled egg", "telur rebus", "soft boiled egg", "egg", "eggs"],
    name: "Boiled Egg",
    portion: "1 large",
    calories: 80,
    proteinG: 6,
    carbsG: 1,
    fatG: 5,
  },
  {
    keywords: ["extra sambal", "sambal"],
    name: "Extra Sambal",
    portion: "2 tbsp",
    calories: 70,
    proteinG: 1,
    carbsG: 6,
    fatG: 5,
  },
  {
    keywords: ["protein shake", "whey"],
    name: "Whey Protein Shake",
    portion: "1 scoop",
    calories: 130,
    proteinG: 25,
    carbsG: 3,
    fatG: 2,
  },
  {
    keywords: ["banana", "pisang"],
    name: "Banana",
    portion: "1 medium",
    calories: 105,
    proteinG: 1.3,
    carbsG: 27,
    fatG: 0.4,
  },
  {
    keywords: ["oats", "oatmeal"],
    name: "Oatmeal",
    portion: "1 bowl",
    calories: 260,
    proteinG: 9,
    carbsG: 46,
    fatG: 5,
  },
  {
    keywords: ["salad", "chicken salad"],
    name: "Grilled Chicken Salad",
    portion: "1 bowl",
    calories: 360,
    proteinG: 32,
    carbsG: 18,
    fatG: 17,
  },
];

function detectMealType(text: string): MealType | undefined {
  const lower = text.toLowerCase();
  if (/\bbreakfast|sarapan\b/.test(lower)) return "breakfast";
  if (/\blunch|makan tengahari\b/.test(lower)) return "lunch";
  if (/\bdinner|supper|makan malam\b/.test(lower)) return "dinner";
  if (/\bsnack|teatime|tea\b/.test(lower)) return "snack";
  return undefined;
}

function extractItems(text: string): MealItemRecord[] {
  const lower = text.toLowerCase();
  const matched: MealItemRecord[] = [];
  const halfRice = /\bhalf\s+rice|separuh\s+nasi\b/i.test(lower);

  for (const entry of MALAYSIAN_FOOD_CATALOG) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      const isRiceDish =
        entry.name.toLowerCase().includes("nasi") ||
        entry.name.toLowerCase().includes("rice");
      const scale = halfRice && isRiceDish ? 0.72 : 1;
      matched.push({
        name: halfRice && isRiceDish ? `${entry.name} (half rice)` : entry.name,
        portion: halfRice && isRiceDish ? "half rice" : entry.portion,
        calories: Math.round(entry.calories * scale),
        proteinG: Math.round(entry.proteinG * scale * 10) / 10,
        carbsG: Math.round(entry.carbsG * scale * 10) / 10,
        fatG: Math.round(entry.fatG * scale * 10) / 10,
      });
    }
  }
  return matched;
}

function sumItems(items: MealItemRecord[]) {
  return items.reduce(
    (acc, i) => ({
      calories: acc.calories + i.calories,
      proteinG: Math.round((acc.proteinG + i.proteinG) * 10) / 10,
      carbsG: Math.round((acc.carbsG + i.carbsG) * 10) / 10,
      fatG: Math.round((acc.fatG + i.fatG) * 10) / 10,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

/**
 * Deterministic, quota-free AI provider for CI tests and offline development
 * when ILMU API credentials are not yet configured. Clearly labeled in UI.
 */
export class MockAIProvider implements AIProvider {
  public readonly name = "mock" as const;
  public readonly modelLabel = "Demo Estimator (Offline Mock)";

  public async interpretMealMessage(
    ctx: InterpretMessageContext,
  ): Promise<AIInterpretation> {
    const raw = ctx.userText.trim();
    const lower = raw.toLowerCase();

    // 1. Delete / remove recent meal
    if (
      /\b(delete|remove|cancel|undo)\b/.test(lower) &&
      /\b(last|that|recent|meal|entry|it)\b/.test(lower)
    ) {
      return {
        intent: "delete_meal",
        replyText: ctx.recentMeal
          ? `Removed "${ctx.recentMeal.title}" from your meal log.`
          : "I couldn't find a recent meal to remove.",
      };
    }

    // 2. Questions & plans & chatter NEVER log a meal
    const isQuestion =
      raw.endsWith("?") ||
      /^(how|what|why|when|is|are|can|should|does|do|tell me|check)\b/i.test(raw);
    const isFuturePlan =
      /\b(thinking of|planning to|might eat|might have|will eat|will have|going to eat|want to eat|later i'll|maybe)\b/i.test(
        lower,
      );
    const isGreetingOrChatter =
      /^(hi|hello|hey|yo|thanks|thank you|ok|okay|nice|cool|good morning|good night|test)[\s!.]*$/i.test(
        raw,
      );

    if (isQuestion) {
      if (/\b(today|eaten|total|left|remaining|summary|calories so far)\b/i.test(lower)) {
        const remaining = ctx.dailyGoal.calories - ctx.dailyTotals.calories;
        return {
          intent: "question",
          replyText: `Today (${ctx.todayDate}) you have logged ${ctx.dailyTotals.calories} kcal across ${ctx.dailyTotals.mealCount} meal(s) (${ctx.dailyTotals.proteinG}g protein). That leaves ${remaining >= 0 ? `${remaining} kcal remaining` : `${Math.abs(remaining)} kcal over`} of your ${ctx.dailyGoal.calories} kcal goal.`,
        };
      }
      const items = extractItems(raw);
      if (items.length > 0) {
        const totals = sumItems(items);
        return {
          intent: "question",
          replyText: `Estimated nutrition for ${items.map((i) => i.name).join(" + ")}: ~${totals.calories} kcal (${totals.proteinG}g protein, ${totals.carbsG}g carbs, ${totals.fatG}g fat). Not logged — let me know if you ate it!`,
        };
      }
      return {
        intent: "question",
        replyText: `You're at ${ctx.dailyTotals.calories} / ${ctx.dailyGoal.calories} kcal today. Ask about any Malaysian dish or tell me what you ate to log it.`,
      };
    }

    if (isFuturePlan) {
      return {
        intent: "chatter",
        replyText:
          "Sounds like a plan! I haven't logged anything yet — just tell me once you've actually had it.",
      };
    }

    if (isGreetingOrChatter) {
      return {
        intent: "chatter",
        replyText:
          "Hey! Tell me what you ate (e.g. 'I had nasi lemak and teh tarik for breakfast') or ask how your calories look today.",
      };
    }

    // 3. Explicit correction of recent meal
    const isCorrection =
      /\b(actually|correction|change|update|edit|fix|instead|make it|was half rice|no sugar|less rice)\b/i.test(
        lower,
      );

    if (isCorrection && ctx.recentMeal) {
      const explicitKcal =
        lower.match(/\b(\d{2,4})\s*(?:kcal|cal|calories)\b/i) ??
        lower.match(/\b(?:kcal|cal|calories)\s*(?:to|is|=|:)?\s*(\d{2,4})\b/i);
      const explicitProtein =
        lower.match(/\b(\d{1,3})\s*g?\s*protein\b/i) ??
        lower.match(/\bprotein\s*(?:to|is|=|:)?\s*(\d{1,3})\s*g?\b/i);
      const items = extractItems(raw);

      if (explicitKcal) {
        const kcal = Number.parseInt(explicitKcal[1], 10);
        const proteinG = explicitProtein
          ? Number.parseInt(explicitProtein[1], 10)
          : ctx.recentMeal.proteinG;
        return {
          intent: "correct_meal",
          replyText: `Updated "${ctx.recentMeal.title}" to ${kcal} kcal (${proteinG}g protein).`,
          correction: {
            calories: kcal,
            proteinG,
            confidence: "high",
          },
        };
      }

      if (/\bhalf\s+rice|less\s+rice\b/i.test(lower)) {
        const reducedCalories = Math.max(120, Math.round(ctx.recentMeal.calories * 0.78));
        const reducedCarbs = Math.max(10, Math.round(ctx.recentMeal.carbsG * 0.65));
        const newTitle = ctx.recentMeal.title.includes("half rice")
          ? ctx.recentMeal.title
          : `${ctx.recentMeal.title} (half rice)`;
        return {
          intent: "correct_meal",
          replyText: `Updated your recent meal to "${newTitle}" (~${reducedCalories} kcal, ${reducedCarbs}g carbs).`,
          correction: {
            title: newTitle,
            calories: reducedCalories,
            carbsG: reducedCarbs,
            confidence: "medium",
          },
        };
      }

      if (items.length > 0) {
        const totals = sumItems(items);
        const title = items.map((i) => i.name).join(" + ");
        return {
          intent: "correct_meal",
          replyText: `Corrected your recent meal to "${title}" (~${totals.calories} kcal, ${totals.proteinG}g protein).`,
          correction: {
            title,
            calories: totals.calories,
            proteinG: totals.proteinG,
            carbsG: totals.carbsG,
            fatG: totals.fatG,
            items,
            confidence: "medium",
          },
        };
      }
    }

    // 4. Merge detail into recent meal within active merge window (e.g., photo + follow-up detail)
    const isDetailContinuation =
      ctx.recentMeal?.inMergeWindow &&
      /^(with|plus|and|also|added|extra|it had|had)\b/i.test(lower) &&
      !/\b(another|again|second|new meal)\b/i.test(lower);

    if (isDetailContinuation && ctx.recentMeal) {
      const addedItems = extractItems(raw);
      const addedTotals =
        addedItems.length > 0
          ? sumItems(addedItems)
          : { calories: 80, proteinG: 2, carbsG: 10, fatG: 3 };
      const addedLabel =
        addedItems.length > 0
          ? addedItems.map((i) => i.name).join(" + ")
          : raw.replace(/^(with|plus|and|also|added)\s+/i, "").trim();

      const mergedCalories = ctx.recentMeal.calories + addedTotals.calories;
      const mergedProtein = Math.round((ctx.recentMeal.proteinG + addedTotals.proteinG) * 10) / 10;
      const mergedCarbs = Math.round((ctx.recentMeal.carbsG + addedTotals.carbsG) * 10) / 10;
      const mergedFat = Math.round((ctx.recentMeal.fatG + addedTotals.fatG) * 10) / 10;
      const mergedTitle = `${ctx.recentMeal.title} + ${addedLabel}`.slice(0, 160);

      return {
        intent: "merge_detail",
        replyText: `Merged "${addedLabel}" into your recent meal: "${mergedTitle}" (~${mergedCalories} kcal).`,
        correction: {
          title: mergedTitle,
          calories: mergedCalories,
          proteinG: mergedProtein,
          carbsG: mergedCarbs,
          fatG: mergedFat,
          confidence: "medium",
        },
      };
    }

    // 5. Explicitly repeated meal ("same again", "another one")
    const isExplicitRepeat = /\b(another|again|same\s+thing|one\s+more|second)\b/i.test(lower);
    if (isExplicitRepeat && extractItems(raw).length === 0 && ctx.recentMeal) {
      return {
        intent: "log_meal",
        replyText: `Logged another "${ctx.recentMeal.title}" (~${ctx.recentMeal.calories} kcal, ${ctx.recentMeal.proteinG}g protein).`,
        meal: {
          title: ctx.recentMeal.title,
          mealType: detectMealType(raw),
          relativeDate: /\byesterday\b/i.test(lower) ? "yesterday" : "today",
          calories: ctx.recentMeal.calories,
          proteinG: ctx.recentMeal.proteinG,
          carbsG: ctx.recentMeal.carbsG,
          fatG: ctx.recentMeal.fatG,
          confidence: "medium",
          items: [],
          isExplicitRepeat: true,
        },
      };
    }

    // 6. Standard meal logging
    const items = extractItems(raw);
    const hasEatingVerb =
      /\b(ate|had|eaten|drank|finished|log|logged|makan|minum|breakfast|lunch|dinner|supper|snack)\b/i.test(
        lower,
      );
    const explicitKcal = lower.match(/\b(\d{2,4})\s*(?:kcal|cal|calories)\b/i);

    if (items.length > 0 || (hasEatingVerb && (explicitKcal || raw.length >= 6))) {
      const mealType = detectMealType(raw);
      const relativeDate = /\byesterday\b/i.test(lower) ? "yesterday" : "today";

      if (items.length > 0) {
        const totals = sumItems(items);
        const finalCalories = explicitKcal ? Number.parseInt(explicitKcal[1], 10) : totals.calories;
        const title = items.map((i) => i.name).join(" + ");
        return {
          intent: "log_meal",
          replyText: `Logged "${title}" (~${finalCalories} kcal, ${totals.proteinG}g protein). Estimates can be edited anytime.`,
          meal: {
            title,
            mealType,
            relativeDate,
            calories: finalCalories,
            proteinG: totals.proteinG,
            carbsG: totals.carbsG,
            fatG: totals.fatG,
            confidence: "medium",
            items,
            isExplicitRepeat,
          },
        };
      }

      // Generic meal with eating verb
      const cleanedTitle = raw
        .replace(/^(i\s+)?(just\s+)?(ate|had|eaten|drank|log|logged|makan)\s+/i, "")
        .replace(/\bfor\s+(breakfast|lunch|dinner|supper|snack|today|yesterday)\b/gi, "")
        .trim()
        .slice(0, 120);

      const finalCalories = explicitKcal ? Number.parseInt(explicitKcal[1], 10) : 420;
      const title = cleanedTitle.length > 0 ? cleanedTitle : "Logged Meal";
      return {
        intent: "log_meal",
        replyText: `Logged "${title}" (~${finalCalories} kcal, estimated). Let me know if you'd like to adjust portion or calories.`,
        meal: {
          title,
          mealType,
          relativeDate,
          calories: finalCalories,
          proteinG: 18,
          carbsG: 48,
          fatG: 16,
          confidence: "low",
          items: [
            {
              name: title,
              portion: "1 serving",
              calories: finalCalories,
              proteinG: 18,
              carbsG: 48,
              fatG: 16,
            },
          ],
          isExplicitRepeat,
        },
      };
    }

    // 7. Fallback clarification — never guess and silently log
    return {
      intent: "clarify",
      clarificationReason: "Unclear whether this is a meal to log or a question.",
      replyText:
        "Did you want me to log that as a meal, or are you just asking? Try saying e.g. 'I had roti canai and teh tarik for breakfast'.",
    };
  }
}
