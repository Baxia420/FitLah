import crypto from "node:crypto";

export interface LogRecord {
  level: "info" | "warn" | "error";
  event: string;
  correlationId: string;
  durationMs?: number;
  status?: string;
  provider?: string;
  errorCode?: string;
  actorHash?: string;
  httpStatus?: number;
}

export function createCorrelationId(incoming?: string | null): string {
  if (incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming.trim())) {
    return incoming.trim();
  }
  return crypto.randomUUID();
}

export function hashIdentifier(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 12);
}

/**
 * Redacted structured logger.
 * Explicitly accepts only safe operational metadata — never raw meal text,
 * personal notes, credentials, emails, phone numbers, or photos.
 */
export function logEvent(record: LogRecord): void {
  const payload = {
    ts: new Date().toISOString(),
    service: "fitlah",
    level: record.level,
    event: record.event,
    correlationId: record.correlationId,
    ...(record.durationMs !== undefined ? { durationMs: Math.round(record.durationMs) } : {}),
    ...(record.status ? { status: record.status } : {}),
    ...(record.provider ? { provider: record.provider } : {}),
    ...(record.errorCode ? { errorCode: record.errorCode } : {}),
    ...(record.actorHash ? { actorHash: record.actorHash } : {}),
    ...(record.httpStatus !== undefined ? { httpStatus: record.httpStatus } : {}),
  };

  const line = JSON.stringify(payload);
  if (record.level === "error") {
    console.error(line);
  } else if (record.level === "warn") {
    console.warn(line);
  } else if (process.env.NODE_ENV !== "test") {
    console.info(line);
  }
}
