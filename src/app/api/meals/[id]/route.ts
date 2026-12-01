import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  deleteMealRecordForActor,
  updateMealRecordForActor,
  updateMealSchema,
} from "@/server/domain/meals-service";
import { AuthorizationError } from "@/server/domain/partner-service";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid meal ID.", correlationId }, { status: 400 });
  }

  const json = await request.json().catch(() => null);
  const parsed = updateMealSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid meal update payload.",
        correlationId,
      },
      { status: 400 },
    );
  }

  try {
    const updated = await updateMealRecordForActor(db, user.id, id, {
      ...parsed.data,
      confidence: "user_exact",
    });

    if (!updated) {
      return NextResponse.json({ error: "Meal not found.", correlationId }, { status: 404 });
    }

    logEvent({
      level: "info",
      event: "meals.updated",
      correlationId,
      actorHash: hashIdentifier(user.id),
      httpStatus: 200,
    });

    return NextResponse.json({ meal: updated, correlationId });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json({ error: "Failed to update meal.", correlationId }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid meal ID.", correlationId }, { status: 400 });
  }

  try {
    const deleted = await deleteMealRecordForActor(db, user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: "Meal not found.", correlationId }, { status: 404 });
    }

    logEvent({
      level: "info",
      event: "meals.deleted",
      correlationId,
      actorHash: hashIdentifier(user.id),
      httpStatus: 200,
    });

    return NextResponse.json({ ok: true, id, correlationId });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json({ error: "Failed to delete meal.", correlationId }, { status: 500 });
  }
}
