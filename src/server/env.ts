import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  APP_TIMEZONE: z.string().min(1).default("Asia/Kuala_Lumpur"),
  SESSION_SECRET: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  AI_PROVIDER: z.enum(["ilmu", "mock"]).default("mock"),
  ILMU_API_BASE_URL: z.string().url().default("https://api.ilmu.ai/v1"),
  ILMU_API_KEY: z.string().optional(),
  ILMU_MODEL_ID: z.string().optional(),
  ILMU_TEXT_MODEL_ID: z.string().optional(),
  ILMU_VISION_MODEL_ID: z.string().optional(),
  ILMU_FALLBACK_MODEL_ID: z.string().optional(),
  ILMU_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  ILMU_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(1000).default(60),
  AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(2_000_000).default(120_000),
  AI_DEMO_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(200).default(10),
  AI_DEMO_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(500).max(200_000).default(15_000),
  AI_APP_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(10_000).default(250),
  AI_APP_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(10_000_000).default(500_000),
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(120).default(6),
  AI_APP_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(600).default(20),
  ENABLE_DEMO_ACCOUNT: z
    .enum(["true", "false"])
    .default("true")
    .transform((val) => val === "true"),
  DEMO_USER_EMAIL: z.string().email().default("judge@fitlah.demo"),
  DEMO_USER_PASSWORD: z.string().min(8).default("FitLah-Judge-Demo-2026!"),
});

export type AppEnv = z.infer<typeof envSchema> & {
  resolvedSessionSecret: string;
  resolvedDatabaseUrl: string;
  resolvedIlmuTextModel: string;
  resolvedIlmuVisionModel: string;
  resolvedIlmuFallbackModel: string;
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.parse(process.env);
  const isProd = parsed.NODE_ENV === "production";

  const resolvedSessionSecret =
    parsed.SESSION_SECRET && parsed.SESSION_SECRET.length >= 32
      ? parsed.SESSION_SECRET
      : isProd
        ? (() => {
            throw new Error(
              "SESSION_SECRET must be set to at least 32 characters in production.",
            );
          })()
        : "fitlah-local-dev-only-session-secret-change-in-production";

  const resolvedDatabaseUrl =
    parsed.DATABASE_URL && parsed.DATABASE_URL.trim().length > 0
      ? parsed.DATABASE_URL.trim()
      : parsed.NODE_ENV === "test"
        ? "pglite://memory"
        : "pglite://./.data/fitlah-pglite";

  // Verified against https://api.ilmu.ai/v1 on 2026-12-01:
  // - ilmu-mini-v3.3: 763ms, 244 tokens, 100% schema valid (text routing primary)
  // - ilmu-vision-v1.3: 815ms, 220 tokens, 100% schema valid (vision routing primary)
  // - ilmu-glm-5.3-flash: 1633ms text / 3280ms vision (bounded fallback)
  const resolvedIlmuTextModel =
    parsed.ILMU_TEXT_MODEL_ID?.trim() ||
    parsed.ILMU_MODEL_ID?.trim() ||
    "ilmu-mini-v3.3";

  const resolvedIlmuVisionModel =
    parsed.ILMU_VISION_MODEL_ID?.trim() || "ilmu-vision-v1.3";

  const resolvedIlmuFallbackModel =
    parsed.ILMU_FALLBACK_MODEL_ID?.trim() || "ilmu-glm-5.3-flash";

  cachedEnv = {
    ...parsed,
    resolvedSessionSecret,
    resolvedDatabaseUrl,
    resolvedIlmuTextModel,
    resolvedIlmuVisionModel,
    resolvedIlmuFallbackModel,
  };

  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
