import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  listAssistantMessages,
  processAssistantMessage,
} from "@/server/domain/assistant-service";
import { listDailyMeals } from "@/server/domain/meals-service";
import { createCorrelationId } from "@/server/logger";
import { formatDateInTimezone } from "@/server/time";

export const dynamic = "force-dynamic";

const sendMessageSchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty.").max(1000),
  clientMessageId: z.string().trim().min(4).max(100).optional(),
});

export async function GET(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const provider = await getActiveAIProvider();
  const messages = await listAssistantMessages(db, user.id, 40);
  return NextResponse.json({
    messages,
    aiProvider: provider.name,
    aiModelLabel: provider.modelLabel,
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

  const provider = await getActiveAIProvider();
  const result = await processAssistantMessage({
    db,
    user,
    provider,
    text: parsed.data.text,
    channel: "web",
    clientMessageId: parsed.data.clientMessageId,
    correlationId,
  });

  const todayDate = formatDateInTimezone(new Date(), user.timezone);
  const dailySummary = await listDailyMeals(db, user.id, todayDate);

  return NextResponse.json(
    {
      ...result,
      dailySummary,
    },
    { status: result.status === "failed" ? 502 : 200 },
  );
}
