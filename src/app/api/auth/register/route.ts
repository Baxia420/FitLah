import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/server/auth/password";
import { createSession, setSessionCookie } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";
import { normalizeTimezone } from "@/server/time";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(180),
  displayName: z.string().trim().min(1, "Display name is required.").max(80),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  timezone: z.string().optional(),
  dailyCalorieGoal: z.coerce.number().int().min(800).max(8000).optional(),
});

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  try {
    const json = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid registration input.",
          correlationId,
        },
        { status: 400 },
      );
    }

    const db = await getDb();
    const email = parsed.data.email.toLowerCase();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing[0]) {
      return NextResponse.json(
        { error: "An account with this email already exists.", correlationId },
        { status: 409 },
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        email,
        displayName: parsed.data.displayName,
        passwordHash: hashPassword(parsed.data.password),
        timezone: normalizeTimezone(parsed.data.timezone),
        dailyCalorieGoal: parsed.data.dailyCalorieGoal ?? 2000,
        isDemo: false,
      })
      .returning();

    const session = await createSession(db, created.id);
    await setSessionCookie(session.token, session.expiresAt);

    logEvent({
      level: "info",
      event: "auth.register.ok",
      correlationId,
      actorHash: hashIdentifier(created.id),
      httpStatus: 201,
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          email: created.email,
          displayName: created.displayName,
          timezone: created.timezone,
          dailyCalorieGoal: created.dailyCalorieGoal,
          dailyProteinGoalG: created.dailyProteinGoalG,
          dailyCarbsGoalG: created.dailyCarbsGoalG,
          dailyFatGoalG: created.dailyFatGoalG,
          isDemo: created.isDemo,
        },
        correlationId,
      },
      { status: 201 },
    );
  } catch {
    logEvent({
      level: "error",
      event: "auth.register.error",
      correlationId,
      httpStatus: 500,
    });
    return NextResponse.json(
      { error: "Could not create account right now.", correlationId },
      { status: 500 },
    );
  }
}
