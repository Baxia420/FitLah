import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import {
  revokePartnerPermission,
  updatePartnerPermission,
} from "@/server/domain/partner-service";
import { createCorrelationId } from "@/server/logger";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const patchSchema = z.object({
  canViewMeals: z.boolean().optional(),
  canLogMeals: z.boolean().optional(),
  canEditMeals: z.boolean().optional(),
});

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
    return NextResponse.json({ error: "Invalid permission ID.", correlationId }, { status: 400 });
  }

  const json = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid permission update.", correlationId }, { status: 400 });
  }

  const ok = await updatePartnerPermission(db, user.id, id, parsed.data);
  if (!ok) {
    return NextResponse.json({ error: "Permission grant not found.", correlationId }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id, correlationId });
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
    return NextResponse.json({ error: "Invalid permission ID.", correlationId }, { status: 400 });
  }

  const ok = await revokePartnerPermission(db, user.id, id);
  if (!ok) {
    return NextResponse.json({ error: "Permission grant not found.", correlationId }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id, correlationId });
}
