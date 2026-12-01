import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import {
  createManualMealSchema,
  createMealRecord,
  listDailyMeals,
} from "@/server/domain/meals-service";
import {
  assertCanAccessUserMeals,
  AuthorizationError,
} from "@/server/domain/partner-service";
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
  const requestedUserId = url.searchParams.get("userId");
  const targetUserId = requestedUserId && z.string().uuid().safeParse(requestedUserId).success
    ? requestedUserId
    : user.id;

  try {
    await assertCanAccessUserMeals(db, user.id, targetUserId, "view");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json({ error: "Forbidden", correlationId }, { status: 403 });
  }

  const targetUser =
    targetUserId === user.id
      ? user
      : (
          await db
            .select()
            .from(users)
            .where(eq(users.id, targetUserId))
            .limit(1)
        )[0];

  if (!targetUser) {
    return NextResponse.json({ error: "User not found", correlationId }, { status: 404 });
  }

  const date =
    requestedDate && isValidCalendarDate(requestedDate)
      ? requestedDate
      : formatDateInTimezone(new Date(), targetUser.timezone);

  const summary = await listDailyMeals(db, targetUserId, date);
  return NextResponse.json({
    ...summary,
    goals: {
      calories: targetUser.dailyCalorieGoal,
      proteinG: targetUser.dailyProteinGoalG,
      carbsG: targetUser.dailyCarbsGoalG,
      fatG: targetUser.dailyFatGoalG,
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

  const targetUserId = parsed.data.targetUserId ?? user.id;
  try {
    await assertCanAccessUserMeals(db, user.id, targetUserId, "log");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json({ error: "Forbidden", correlationId }, { status: 403 });
  }

  const meal = await createMealRecord(db, {
    userId: targetUserId,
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
