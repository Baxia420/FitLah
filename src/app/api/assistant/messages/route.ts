import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getDailyAiUsage } from "@/server/domain/ai-usage-service";
import {
  listAssistantMessages,
  processAssistantMessage,
} from "@/server/domain/assistant-service";
import { listDailyMeals } from "@/server/domain/meals-service";
import { createCorrelationId } from "@/server/logger";
import { formatDateInTimezone } from "@/server/time";
import { validateImageAttachments } from "@/shared/media-limits";

export const dynamic = "force-dynamic";

const imageInputSchema = z.object({
  mimeType: z.string().min(1).max(60),
  dataUrl: z.string().min(1),
  sizeBytes: z.number().int().nonnegative().optional(),
});

const sendMessageSchema = z.object({
  text: z.string().trim().max(1000).optional().default(""),
  images: z.array(imageInputSchema).optional().default([]),
  clientMessageId: z.string().trim().min(4).max(100).optional(),
});

export async function GET(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const todayDate = formatDateInTimezone(new Date(), user.timezone);
  const [provider, messages, usage] = await Promise.all([
    getActiveAIProvider(),
    listAssistantMessages(db, user.id, 40),
    getDailyAiUsage(db, user.id, todayDate, { isDemo: user.isDemo }),
  ]);

  return NextResponse.json({
    messages,
    aiProvider: provider.name,
    aiModelLabel: provider.modelLabel,
    usage,
    correlationId,
  });
}

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = sendMessageSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid message payload.",
        correlationId,
      },
      { status: 400 },
    );
  }

  const hasText = parsed.data.text.trim().length > 0;
  const hasImages = parsed.data.images.length > 0;
  if (!hasText && !hasImages) {
    return NextResponse.json(
      { error: "Please enter a message or attach at least one meal photo.", correlationId },
      { status: 400 },
    );
  }

  const validatedImages = validateImageAttachments(parsed.data.images);
  if (!validatedImages.ok) {
    const status =
      validatedImages.code === "IMAGE_TOO_LARGE" ||
      validatedImages.code === "TOTAL_PAYLOAD_TOO_LARGE"
        ? 413
        : 400;
    return NextResponse.json(
      {
        error: validatedImages.message,
        errorCode: validatedImages.code,
        correlationId,
      },
      { status },
    );
  }

  const provider = await getActiveAIProvider();
  const result = await processAssistantMessage({
    db,
    user,
    provider,
    text: parsed.data.text,
    images: validatedImages.images,
    channel: "web",
    clientMessageId: parsed.data.clientMessageId,
    correlationId,
  });

  const todayDate = formatDateInTimezone(new Date(), user.timezone);
  const dailySummary = await listDailyMeals(db, user.id, todayDate);

  const errorCode = (result.assistantMessage.metadata?.errorCode as string | undefined) ?? "";
  const httpStatus =
    result.status === "failed"
      ? errorCode === "BUDGET_EXCEEDED" || errorCode === "RATE_LIMITED"
        ? 429
        : 502
      : 200;

  return NextResponse.json(
    {
      ...result,
      dailySummary,
    },
    { status: httpStatus },
  );
}
