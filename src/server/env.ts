import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  APP_TIMEZONE: z.string().min(1).default("Asia/Kuala_Lumpur"),
  SESSION_SECRET: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  AI_PROVIDER: z.enum(["ilmu", "mock"]).default("mock"),
  ILMU_API_BASE_URL: z.string().url().default("https://api.ilmu.ytlailabs.com/v1"),
  ILMU_API_KEY: z.string().optional(),
  ILMU_MODEL_ID: z.string().optional(),
  ILMU_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  ILMU_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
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

  cachedEnv = {
    ...parsed,
    resolvedSessionSecret,
    resolvedDatabaseUrl,
  };

  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
