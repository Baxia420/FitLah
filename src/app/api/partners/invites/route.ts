import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  AuthorizationError,
  createPartnerInvite,
  revokePartnerInvite,
} from "@/server/domain/partner-service";
import { createCorrelationId } from "@/server/logger";

export const dynamic = "force-dynamic";

const createInviteSchema = z.object({
  inviteeEmail: z.string().trim().email().optional().or(z.literal("")),
  canViewMeals: z.boolean().default(true),
  canLogMeals: z.boolean().default(true),
  canEditMeals: z.boolean().default(false),
});

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = createInviteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid invite payload.", correlationId },
      { status: 400 },
    );
  }

  try {
    const invite = await createPartnerInvite(db, user, {
      inviteeEmail: parsed.data.inviteeEmail || null,
      canViewMeals: parsed.data.canViewMeals,
      canLogMeals: parsed.data.canLogMeals,
      canEditMeals: parsed.data.canEditMeals,
    });
    return NextResponse.json({ invite, correlationId }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, correlationId },
        { status: err.statusCode },
      );
    }
    return NextResponse.json(
      { error: "Failed to create invite.", correlationId },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const db = await getDb();
  const user = await getRequestSessionUser(db);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", correlationId }, { status: 401 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid invite ID.", correlationId }, { status: 400 });
  }

  const revoked = await revokePartnerInvite(db, user.id, id);
  if (!revoked) {
    return NextResponse.json({ error: "Invite not found.", correlationId }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id, correlationId });
}
