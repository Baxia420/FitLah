import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import type { FitLahDb } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { getEnv } from "@/server/env";

export const SESSION_COOKIE_NAME = "fitlah_session";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  dailyCalorieGoal: number;
  dailyProteinGoalG: number;
  dailyCarbsGoalG: number;
  dailyFatGoalG: number;
  isDemo: boolean;
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHmac("sha256", getEnv().resolvedSessionSecret)
    .update(token)
    .digest("hex");
}

export async function createSession(
  db: FitLahDb,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function getUserBySessionToken(
  db: FitLahDb,
  token: string | undefined | null,
): Promise<AuthenticatedUser | null> {
  if (!token || token.length < 16) {
    return null;
  }
  const tokenHash = hashSessionToken(token);
  const now = new Date();

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      timezone: users.timezone,
      dailyCalorieGoal: users.dailyCalorieGoal,
      dailyProteinGoalG: users.dailyProteinGoalG,
      dailyCarbsGoalG: users.dailyCarbsGoalG,
      dailyFatGoalG: users.dailyFatGoalG,
      isDemo: users.isDemo,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  return rows[0] ?? null;
}

export async function revokeSessionToken(db: FitLahDb, token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  const isProd = getEnv().NODE_ENV === "production";
  const isHttps = getEnv().NEXT_PUBLIC_APP_URL.startsWith("https://");

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd && isHttps,
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getRequestSessionUser(
  db: FitLahDb,
): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(db, token);
}
