/**
 * Bounded live-ILMU smoke test for the competition edition estimator.
 * Synthetic input only (no private food data). Single request, text-only,
 * exits 0/1. Run manually: pnpm exec tsx scripts/estimate-smoke.ts
 */
import { IlmuEstimateProvider } from "@/server/ai/estimate-provider";
import { resetEnvCache } from "@/server/env";
import { createCorrelationId } from "@/server/logger";

async function main() {
  // Load .env for local runs (dotenv is a devDependency; harmless elsewhere)
  const { config } = await import("dotenv");
  config();
  resetEnvCache();
  const { getEnv } = await import("@/server/env");
  const env = getEnv();

  if (env.AI_PROVIDER !== "ilmu" || !env.ILMU_API_KEY) {
    console.error("SKIP: AI_PROVIDER is not 'ilmu' or ILMU_API_KEY missing.");
    process.exit(0);
  }

  const provider = new IlmuEstimateProvider({
    baseUrl: env.ILMU_API_BASE_URL,
    apiKey: env.ILMU_API_KEY,
    textModelId: env.resolvedIlmuTextModel,
    visionModelId: env.resolvedIlmuVisionModel,
    fallbackModelId: env.resolvedIlmuFallbackModel,
    timeoutMs: env.ILMU_REQUEST_TIMEOUT_MS,
    maxRetries: 1,
  });

  const correlationId = createCorrelationId(null);
  const start = Date.now();
  const result = await provider.estimateFromMessage({
    text: "nasi lemak with fried chicken and sambal",
    images: [],
    timezone: "Asia/Kuala_Lumpur",
    todayDate: "2026-12-05",
    recentEstimate: null,
    correlationId,
  });

  const elapsed = Date.now() - start;
  console.log(
    JSON.stringify(
      {
        ok: true,
        modelId: result.modelId,
        kind: result.kind,
        latencyMs: elapsed,
        usage: result.usage,
        estimate: {
          title: result.estimate?.title,
          calories: result.estimate?.calories,
          proteinG: result.estimate?.proteinG,
          carbsG: result.estimate?.carbsG,
          fatG: result.estimate?.fatG,
          fibreG: result.estimate?.fibreG,
          confidence: result.estimate?.confidence,
          uncertaintyNote: result.estimate?.uncertaintyNote,
          itemCount: result.estimate?.items.length ?? 0,
        },
      },
      null,
      2,
    ),
  );

  if (result.kind !== "estimate" || !result.estimate || result.estimate.fibreG <= 0) {
    console.error("FAIL: no estimate or zero fibre returned.");
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("FAIL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
