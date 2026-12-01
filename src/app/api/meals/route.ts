import { NextResponse } from "next/server";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  createManualMealSchema,
  createMealRecord,
  listDailyMeals,
} from "@/server/domain/meals-service";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";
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

  const summary = await listDailyMeals(db, user.id, date);
  return NextResponse.json({
    ...summary,
    goals: {
      calories: user.dailyCalorieGoal,
      proteinG: user.dailyProteinGoalG,
      carbsG: user.dailyCarbsGoalG,
      fatG: user.dailyFatGoalG,
    },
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
  const parsed = createManualMealSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid meal payload.",
        correlationId,
      },
      { status: 400 },
    );
  }

  if (parsed.data.mealDate && !isValidCalendarDate(parsed.data.mealDate)) {
    return NextResponse.json(
      { error: "Invalid mealDate format. Expected YYYY-MM-DD.", correlationId },
      { status: 400 },
    );
  }

  const meal = await createMealRecord(db, {
    userId: user.id,
    loggedByUserId: user.id,
    timezone: user.timezone,
    title: parsed.data.title,
    mealType: parsed.data.mealType,
    mealDate: parsed.data.mealDate,
    calories: parsed.data.calories,
    proteinG: parsed.data.proteinG,
    carbsG: parsed.data.carbsG,
    fatG: parsed.data.fatG,
    notes: parsed.data.notes ?? null,
    source: "manual",
    confidence: "user_exact",
    items: parsed.data.items,
  });

  logEvent({
    level: "info",
    event: "meals.manual.created",
    correlationId,
    actorHash: hashIdentifier(user.id),
    httpStatus: 201,
  });

  return NextResponse.json({ meal, correlationId }, { status: 201 });
}
