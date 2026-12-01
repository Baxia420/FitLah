import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  acceptPartnerInvite,
  AuthorizationError,
} from "@/server/domain/partner-service";
import { createCorrelationId } from "@/server/logger";

export const dynamic = "force-dynamic";

const acceptSchema = z.object({
  inviteCode: z.string().trim().min(4).max(32),
  grantReciprocal: z.boolean().default(true),
});

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = acceptSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid invite code.", correlationId },
      { status: 400 },
    );
  }

  try {
    const result = await acceptPartnerInvite(db, user, {
      inviteCode: parsed.data.inviteCode,
      grantReciprocal: parsed.data.grantReciprocal,
    });
    return NextResponse.json({ ok: true, ...result, correlationId });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json(
      { error: "Could not accept invite.", correlationId },
      { status: 500 },
    );
  }
}
