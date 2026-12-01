import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = await getDb();
    await revokeSessionToken(db, token);
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
