import { and, eq, gte } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { aiUsageLogs } from "@/server/db/schema";
import { getEnv } from "@/server/env";

export type AiBlockReason =
  | "USER_RATE_LIMITED"
  | "APP_RATE_LIMITED"
  | "USER_DAILY_BUDGET_EXCEEDED"
  | "APP_DAILY_BUDGET_EXCEEDED";

export interface DailyAiUsageSummary {
  usageDate: string;
  requestsUsed: number;
  tokensUsed: number;
  requestLimit: number;
  tokenLimit: number;
  remainingRequests: number;
  remainingTokens: number;
  appRequestsUsed: number;
  appRequestLimit: number;
  appTokensUsed: number;
  appTokenLimit: number;
  userRequestsLastMinute: number;
  userRateLimitPerMinute: number;
  appRequestsLastMinute: number;
  appRateLimitPerMinute: number;
  isExceeded: boolean;
  blockReason: AiBlockReason | null;
}

export interface AiBudgetOverrides {
  requestLimit?: number;
  tokenLimit?: number;
  appRequestLimit?: number;
  appTokenLimit?: number;
  userRateLimitPerMinute?: number;
  appRateLimitPerMinute?: number;
}

export async function getDailyAiUsage(
  db: FitLahDb,
  userId: string,
  usageDate: string,
  options?: {
    isDemo?: boolean;
    now?: Date;
    overrides?: AiBudgetOverrides;
  },
): Promise<DailyAiUsageSummary> {
  const env = getEnv();
  const isDemo = options?.isDemo ?? false;
  const now = options?.now ?? new Date();
  const oneMinuteAgo = new Date(now.getTime() - 60_000);

  const requestLimit =
    options?.overrides?.requestLimit ??
    (isDemo ? env.AI_DEMO_DAILY_REQUEST_LIMIT : env.AI_DAILY_REQUEST_LIMIT);
  const tokenLimit =
    options?.overrides?.tokenLimit ??
    (isDemo ? env.AI_DEMO_DAILY_TOKEN_LIMIT : env.AI_DAILY_TOKEN_LIMIT);
  const appRequestLimit =
    options?.overrides?.appRequestLimit ?? env.AI_APP_DAILY_REQUEST_LIMIT;
  const appTokenLimit =
    options?.overrides?.appTokenLimit ?? env.AI_APP_DAILY_TOKEN_LIMIT;
  const userRateLimitPerMinute =
    options?.overrides?.userRateLimitPerMinute ?? env.AI_RATE_LIMIT_PER_MINUTE;
  const appRateLimitPerMinute =
    options?.overrides?.appRateLimitPerMinute ?? env.AI_APP_RATE_LIMIT_PER_MINUTE;

  const [todayRows, recentRows] = await Promise.all([
    db
      .select({
        userId: aiUsageLogs.userId,
        status: aiUsageLogs.status,
        totalTokens: aiUsageLogs.totalTokens,
      })
      .from(aiUsageLogs)
      .where(eq(aiUsageLogs.usageDate, usageDate)),
    db
      .select({
        userId: aiUsageLogs.userId,
        status: aiUsageLogs.status,
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.usageDate, usageDate), gte(aiUsageLogs.createdAt, oneMinuteAgo))),
  ]);

  let requestsUsed = 0;
  let tokensUsed = 0;
  let appRequestsUsed = 0;
  let appTokensUsed = 0;

  for (const row of todayRows) {
    if (row.status === "budget_blocked") continue;
    appRequestsUsed += 1;
    appTokensUsed += row.totalTokens;
    if (row.userId === userId) {
      requestsUsed += 1;
      tokensUsed += row.totalTokens;
    }
  }

  let userRequestsLastMinute = 0;
  let appRequestsLastMinute = 0;
  for (const row of recentRows) {
    if (row.status === "budget_blocked") continue;
    appRequestsLastMinute += 1;
    if (row.userId === userId) {
      userRequestsLastMinute += 1;
    }
  }

  let blockReason: AiBlockReason | null = null;
  if (appRequestsUsed >= appRequestLimit || appTokensUsed >= appTokenLimit) {
    blockReason = "APP_DAILY_BUDGET_EXCEEDED";
  } else if (requestsUsed >= requestLimit || tokensUsed >= tokenLimit) {
    blockReason = "USER_DAILY_BUDGET_EXCEEDED";
  } else if (appRequestsLastMinute >= appRateLimitPerMinute) {
    blockReason = "APP_RATE_LIMITED";
  } else if (userRequestsLastMinute >= userRateLimitPerMinute) {
    blockReason = "USER_RATE_LIMITED";
  }

  return {
    usageDate,
    requestsUsed,
    tokensUsed,
    requestLimit,
    tokenLimit,
    remainingRequests: Math.max(0, requestLimit - requestsUsed),
    remainingTokens: Math.max(0, tokenLimit - tokensUsed),
    appRequestsUsed,
    appRequestLimit,
    appTokensUsed,
    appTokenLimit,
    userRequestsLastMinute,
    userRateLimitPerMinute,
    appRequestsLastMinute,
    appRateLimitPerMinute,
    isExceeded: blockReason !== null,
    blockReason,
  };
}

export async function recordAiUsage(
  db: FitLahDb,
  entry: {
    userId: string;
    correlationId: string;
    provider: string;
    modelId: string;
    operation: "text" | "vision";
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    latencyMs: number;
    status: "ok" | "error" | "budget_blocked";
    usageDate: string;
    now?: Date;
  },
): Promise<void> {
  await db.insert(aiUsageLogs).values({
    userId: entry.userId,
    correlationId: entry.correlationId,
    provider: entry.provider,
    modelId: entry.modelId,
    operation: entry.operation,
    promptTokens: Math.max(0, Math.round(entry.promptTokens)),
    completionTokens: Math.max(0, Math.round(entry.completionTokens)),
    totalTokens: Math.max(0, Math.round(entry.totalTokens)),
    latencyMs: Math.max(0, Math.round(entry.latencyMs)),
    status: entry.status,
    usageDate: entry.usageDate,
    createdAt: entry.now ?? new Date(),
  });
}
