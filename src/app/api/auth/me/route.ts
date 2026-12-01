import { NextResponse } from "next/server";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { formatDateInTimezone } from "@/server/time";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const provider = await getActiveAIProvider();
  return NextResponse.json({
    authenticated: true,
    user,
    todayDate: formatDateInTimezone(new Date(), user.timezone),
    aiProvider: provider.name,
    aiModelLabel: provider.modelLabel,
  });
}
