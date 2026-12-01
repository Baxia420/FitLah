import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { listDailyMeals, type DailySummaryDto } from "@/server/domain/meals-service";
import { listPartnerState } from "@/server/domain/partner-service";
import { createCorrelationId } from "@/server/logger";
import { formatDateInTimezone, isValidCalendarDate } from "@/server/time";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const url = new URL(request.url);
  const requestedDate = url.searchParams.get("date");
  const date =
    requestedDate && isValidCalendarDate(requestedDate)
      ? requestedDate
      : formatDateInTimezone(new Date(), user.timezone);

  const state = await listPartnerState(db, user.id);

  const partnerSummaries: Array<{
    partnerUserId: string;
    partnerDisplayName: string;
    dailyCalorieGoal: number;
    canLogMeals: boolean;
    canEditMeals: boolean;
    summary: DailySummaryDto;
  }> = [];

  for (const grant of state.sharedWithMe) {
    if (!grant.canViewMeals) continue;
    const [partnerUserRows, summary] = await Promise.all([
      db
        .select({ dailyCalorieGoal: users.dailyCalorieGoal })
        .from(users)
        .where(eq(users.id, grant.partnerUserId))
        .limit(1),
      listDailyMeals(db, grant.partnerUserId, date),
    ]);
    partnerSummaries.push({
      partnerUserId: grant.partnerUserId,
      partnerDisplayName: grant.partnerDisplayName,
      dailyCalorieGoal: partnerUserRows[0]?.dailyCalorieGoal ?? 2000,
      canLogMeals: grant.canLogMeals,
      canEditMeals: grant.canEditMeals,
      summary,
    });
  }

  return NextResponse.json({
    ...state,
    date,
    partnerSummaries,
    correlationId,
  });
}
