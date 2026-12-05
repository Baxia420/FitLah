import { z } from "zod";

/**
 * FitLah edition switch (single source of truth, server-side enforced).
 *
 * - "full" (default): The long-term personal tracking edition — accounts,
 *   persistence, partners, WhatsApp. This is what runs on `main`.
 * - "competition": The ILMUcode Jom Bina privacy-first edition — no accounts,
 *   no persistence of meals/photos/conversations, anonymous access, stateless
 *   AI estimation with fibre, Malaysian & South Asian food focus, synthetic
 *   illustrative dashboards, and in-memory rate/budget guards.
 *
 * Competition-mode restrictions are enforced in server code (route handlers
 * and services), NOT by hiding UI components.
 */
export type FitLahEdition = "full" | "competition";

const editionSchema = z
  .enum(["full", "competition"])
  .default("full");

export function getEdition(): FitLahEdition {
  const raw = process.env.FITLAH_EDITION;
  const parsed = editionSchema.safeParse(raw);
  return parsed.success ? parsed.data : "full";
}

export function isCompetitionMode(): boolean {
  return getEdition() === "competition";
}

export function isFullEdition(): boolean {
  return getEdition() === "full";
}

/**
 * Competition mode 403 response for blocked persistence endpoints.
 * Enforced server-side regardless of what the client UI shows.
 */
export function competitionBlockedResponse(correlationId: string) {
  return Response.json(
    {
      error:
        "This endpoint is disabled in the privacy-first competition edition. FitLah does not collect or persist personal consumption histories.",
      edition: "competition",
      correlationId,
    },
    { status: 403 },
  );
}

/**
 * Server-side competition-mode guard for any Next.js route handler.
 * Returns a 403 response when the edition is "competition", null otherwise.
 */
export async function guardCompetitionEdition(
  request: Request,
): Promise<Response | null> {
  if (!isCompetitionMode()) return null;
  const correlationId =
    request.headers.get("x-correlation-id") ?? crypto.randomUUID();
  return competitionBlockedResponse(correlationId);
}
