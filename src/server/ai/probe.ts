import "dotenv/config";
import { getEnv } from "@/server/env";
import { createCorrelationId } from "@/server/logger";
import { IlmuProvider } from "./ilmu-provider";

/**
 * Budget-gated live ILMU API smoke probe (synthetic input only, zero personal health data).
 * Run manually via `pnpm ai:probe` only after ILMU_API_KEY and ILMU_MODEL_ID are set.
 */
async function main() {
  const env = getEnv();
  if (!env.ILMU_API_KEY || !env.ILMU_MODEL_ID) {
    console.error(
      "Blocked: ILMU_API_KEY and ILMU_MODEL_ID must be configured in .env before running live probe.",
    );
    process.exit(1);
  }

  const provider = new IlmuProvider({
    baseUrl: env.ILMU_API_BASE_URL,
    apiKey: env.ILMU_API_KEY,
    modelId: env.ILMU_MODEL_ID,
    timeoutMs: env.ILMU_REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });

  const started = Date.now();
  const result = await provider.interpretMealMessage({
    userText: "I had nasi lemak and kopi o kosong for breakfast",
    todayDate: "2026-12-01",
    timezone: "Asia/Kuala_Lumpur",
    dailyTotals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, mealCount: 0 },
    dailyGoal: { calories: 2000, proteinG: 120 },
    recentMeal: null,
    correlationId: createCorrelationId(),
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        provider: provider.name,
        model: env.ILMU_MODEL_ID,
        latencyMs: Date.now() - started,
        intent: result.intent,
        mealCalories: result.meal?.calories ?? null,
        confidence: result.meal?.confidence ?? null,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("ILMU probe failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
