import { and, eq } from "drizzle-orm";
import type { FitLahDb } from "@/server/db/client";
import { aiUsageLogs } from "@/server/db/schema";
import { getEnv } from "@/server/env";

export interface DailyAiUsageSummary {
  usageDate: string;
  requestsUsed: number;
  tokensUsed: number;
  requestLimit: number;
  tokenLimit: number;
  remainingRequests: number;
  remainingTokens: number;
  isExceeded: boolean;
}

export async function getDailyAiUsage(
  db: FitLahDb,
  userId: string,
  usageDate: string,
  overrides?: { requestLimit?: number; tokenLimit?: number },
): Promise<DailyAiUsageSummary> {
  const env = getEnv();
  const requestLimit = overrides?.requestLimit ?? env.AI_DAILY_REQUEST_LIMIT;
  const tokenLimit = overrides?.tokenLimit ?? env.AI_DAILY_TOKEN_LIMIT;

  const rows = await db
    .select({
      status: aiUsageLogs.status,
      totalTokens: aiUsageLogs.totalTokens,
    })
    .from(aiUsageLogs)
    .where(
      and(eq(aiUsageLogs.userId, userId), eq(aiUsageLogs.usageDate, usageDate)),
    );

  let requestsUsed = 0;
  let tokensUsed = 0;
  for (const row of rows) {
    if (row.status !== "budget_blocked") {
      requestsUsed += 1;
      tokensUsed += row.totalTokens;
    }
  }

  return {
    usageDate,
    requestsUsed,
    tokensUsed,
    requestLimit,
    tokenLimit,
    remainingRequests: Math.max(0, requestLimit - requestsUsed),
    remainingTokens: Math.max(0, tokenLimit - tokensUsed),
    isExceeded: requestsUsed >= requestLimit || tokensUsed >= tokenLimit,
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
