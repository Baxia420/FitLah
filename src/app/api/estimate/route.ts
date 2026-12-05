import { NextResponse } from "next/server";
import { getActiveEstimateProvider, type EstimateResult } from "@/server/ai/estimate-provider";
import {
  checkAnonymousRateLimit,
  deriveAnonymousKey,
  recordAnonymousRequest,
} from "@/server/domain/anonymous-limits";
import { createCorrelationId, logEvent } from "@/server/logger";
import { formatDateInTimezone } from "@/server/time";
import { validateImageAttachments } from "@/shared/media-limits";
import { estimateRequestSchema, foodEstimateSchema } from "@/shared/estimate-schema";
import { normalizeEstimate, type FoodEstimate } from "@/shared/estimate";

export const dynamic = "force-dynamic";

/**
 * Anonymous, stateless food estimation endpoint (competition edition).
 *
 * Privacy guarantees (server-side):
 * - No authentication required; no accounts exist in this mode.
 * - No request content (text, photos, estimates) is persisted anywhere.
 * - Photos are used in-memory for the single AI inference call only.
 * - Rate & budget limits are in-memory per anonymous IP hash.
 */

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(request: Request) {
  const correlationId = createCorrelationId(request.headers.get("x-correlation-id"));
  const ip = clientIp(request);
  const anonKey = deriveAnonymousKey(ip);

  const rateLimit = checkAnonymousRateLimit(anonKey);
  if (rateLimit.isExceeded) {
    logEvent({
      level: "warn",
      event: "estimate.rate_limited",
      correlationId,
      errorCode: rateLimit.blockReason ?? undefined,
    });
    return NextResponse.json(
      {
        error:
          rateLimit.blockReason === "APP_DAILY_BUDGET_EXCEEDED"
            ? "FitLah's shared daily AI budget is exhausted for today. Please try again tomorrow — no data was saved."
            : "Too many estimate requests in a short time. Please wait a moment and retry. No data was saved.",
        errorCode: rateLimit.blockReason ?? undefined,
        correlationId,
      },
      { status: 429 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = estimateRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid estimate request.", correlationId },
      { status: 400 },
    );
  }

  const hasText = parsed.data.text.trim().length > 0;
  const hasImages = parsed.data.images.length > 0;
  if (!hasText && !hasImages) {
    return NextResponse.json(
      { error: "Enter a food description or attach a meal photo.", correlationId },
      { status: 400 },
    );
  }

  const validatedImages = validateImageAttachments(parsed.data.images);
  if (!validatedImages.ok) {
    const status =
      validatedImages.code === "IMAGE_TOO_LARGE" ||
      validatedImages.code === "TOTAL_PAYLOAD_TOO_LARGE"
        ? 413
        : 400;
    return NextResponse.json(
      { error: validatedImages.message, errorCode: validatedImages.code, correlationId },
      { status },
    );
  }

  // Optional client-held current estimate for conversational corrections.
  // Treated strictly as untrusted input — validated and normalized, never stored.
  let recentEstimate: FoodEstimate | null = null;
  const recentRaw = (json as { currentEstimate?: unknown } | null)?.currentEstimate;
  if (recentRaw && typeof recentRaw === "object") {
    const safe = foodEstimateSchema.safeParse(recentRaw);
    if (safe.success) {
      recentEstimate = normalizeEstimate(safe.data);
    }
  }

  const provider = await getActiveEstimateProvider();
  const todayDate = formatDateInTimezone(new Date(), "Asia/Kuala_Lumpur");

  try {
    const result: EstimateResult = await provider.estimateFromMessage({
      text: parsed.data.text,
      images: validatedImages.images.map((img) => ({ dataUrl: img.dataUrl })),
      timezone: "Asia/Kuala_Lumpur",
      todayDate,
      recentEstimate,
      correlationId,
    });

    recordAnonymousRequest(anonKey);

    return NextResponse.json(
      {
        kind: result.kind,
        replyText: result.replyText,
        estimate: result.estimate,
        modelUsed: result.modelId,
        provider: provider.name,
        correlationId,
      },
      { status: 200 },
    );
  } catch {
    logEvent({
      level: "error",
      event: "estimate.failed",
      correlationId,
      errorCode: "UPSTREAM_ERROR",
    });
    return NextResponse.json(
      {
        error:
          "The AI estimator is temporarily unavailable. Nothing was saved — please retry in a moment.",
        correlationId,
      },
      { status: 502 },
    );
  }
}
