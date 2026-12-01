import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/server/auth/password";
import { createSession, setSessionCookie } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  try {
    const json = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid email and password.", correlationId },
        { status: 400 },
      );
    }

    const db = await getDb();
    const email = parsed.data.email.toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const user = rows[0];
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      logEvent({
        level: "warn",
        event: "auth.login.denied",
        correlationId,
        httpStatus: 401,
      });
      return NextResponse.json(
        { error: "Invalid email or password.", correlationId },
        { status: 401 },
      );
    }

    const session = await createSession(db, user.id);
    await setSessionCookie(session.token, session.expiresAt);

    logEvent({
      level: "info",
      event: "auth.login.ok",
      correlationId,
      actorHash: hashIdentifier(user.id),
      httpStatus: 200,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        timezone: user.timezone,
        dailyCalorieGoal: user.dailyCalorieGoal,
        dailyProteinGoalG: user.dailyProteinGoalG,
        dailyCarbsGoalG: user.dailyCarbsGoalG,
        dailyFatGoalG: user.dailyFatGoalG,
        isDemo: user.isDemo,
      },
      correlationId,
    });
  } catch {
    logEvent({
      level: "error",
      event: "auth.login.error",
      correlationId,
      httpStatus: 500,
    });
    return NextResponse.json(
      { error: "Sign in failed. Please try again.", correlationId },
      { status: 500 },
    );
  }
}
