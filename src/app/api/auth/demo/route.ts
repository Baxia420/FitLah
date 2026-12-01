import { NextResponse } from "next/server";
import { ensureDemoUser } from "@/server/auth/demo";
import { createSession, setSessionCookie } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { createCorrelationId, hashIdentifier, logEvent } from "@/server/logger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const env = getEnv();
  if (!env.ENABLE_DEMO_ACCOUNT) {
    return NextResponse.json(
      { error: "Demo account is disabled on this environment.", correlationId },
      { status: 403 },
    );
  }

  const db = await getDb();
  const demoUser = await ensureDemoUser(db);
  const session = await createSession(db, demoUser.id);
  await setSessionCookie(session.token, session.expiresAt);

  logEvent({
    level: "info",
    event: "auth.demo.ok",
    correlationId,
    actorHash: hashIdentifier(demoUser.id),
    httpStatus: 200,
  });

  return NextResponse.json({ user: demoUser, correlationId });
}
