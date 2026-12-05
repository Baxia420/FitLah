import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

/**
 * Server-side edition enforcement (competition mode privacy guarantees).
 *
 * In competition mode (FITLAH_EDITION=competition), every persistence or
 * account endpoint is blocked at the middleware layer — BEFORE any route
 * handler, database call, or session lookup — regardless of what any client
 * sends. Blocked paths cover accounts, meals, conversations, partners, and
 * any personal-data write path.
 *
 * The full edition (main branch default) is completely unaffected: this
 * middleware passes everything through when FITLAH_EDITION is not
 * "competition".
 */

const editionSchema = z.enum(["full", "competition"]).default("full");
const edition = editionSchema.parse(
  typeof process !== "undefined" ? process.env.FITLAH_EDITION : undefined,
);

const COMPETITION_BLOCKED_PREFIXES = [
  "/api/meals",
  "/api/partners",
  "/api/assistant",
  "/api/auth",
];

const COMPETITION_ALLOWED_API_PREFIXES = [
  "/api/estimate",
  "/api/health",
  "/api/ready",
];

const BLOCKED_RESPONSE_BODY = {
  error:
    "This endpoint is disabled in the privacy-first competition edition. FitLah does not collect or persist personal consumption histories, photos, or conversations.",
  edition: "competition",
};

function isBlockedInCompetitionMode(pathname: string): boolean {
  const explicitlyAllowed = COMPETITION_ALLOWED_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (explicitlyAllowed) return false;
  return COMPETITION_BLOCKED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function middleware(request: NextRequest) {
  if (edition !== "competition") {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (isBlockedInCompetitionMode(pathname)) {
    const correlationId = request.headers.get("x-correlation-id") ?? crypto.randomUUID();
    const res = NextResponse.json(
      { ...BLOCKED_RESPONSE_BODY, correlationId },
      { status: 403 },
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
