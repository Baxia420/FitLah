import { getEnv } from "@/server/env";

/**
 * In-memory rate & budget guard for competition mode.
 *
 * Privacy constraints:
 * - No user identity is stored — the key is a salted hash of the client IP,
 *   rotated daily, held only in process memory (never persisted to DB, never
 *   written to logs beyond counts).
 * - Resets on server restart (deliberate: nothing durable about the user).
 * - An absolute cap on total requests guards the API budget in the absence of
 *   persisted usage logs.
 *
 * This complements (not replaces) the DB-backed ai-usage-service used by the
 * full edition. In competition mode, process restarts are acceptable and
 * budget data resets — a trade-off for zero persistence.
 */

export type AnonymousBlockReason =
  | "IP_RATE_LIMITED"
  | "APP_DAILY_BUDGET_EXCEEDED"
  | "APP_RATE_LIMITED";

export interface AnonymousLimitStatus {
  isExceeded: boolean;
  blockReason: AnonymousBlockReason | null;
  remainingRequests: number;
  perMinuteLimit: number;
  requestsLastMinute: number;
}

interface WindowState {
  timestamps: number[];
}

interface AppState {
  totalRequests: number;
  recentTimestamps: number[];
}

const WINDOW_MS = 60_000;

const globalForLimits = globalThis as unknown as {
  __fitlahAnonWindows?: Map<string, WindowState>;
  __fitlahAnonAppState?: AppState;
  __fitlahAnonDayKey?: string;
};

function getAnonWindows(): Map<string, WindowState> {
  if (!globalForLimits.__fitlahAnonWindows) {
    globalForLimits.__fitlahAnonWindows = new Map();
  }
  return globalForLimits.__fitlahAnonWindows;
}

function getAnonAppState(): AppState {
  if (!globalForLimits.__fitlahAnonAppState) {
    globalForLimits.__fitlahAnonAppState = { totalRequests: 0, recentTimestamps: [] };
  }
 return globalForLimits.__fitlahAnonAppState;
}

function todayKey(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function pruneTimestamps(list: number[], now: number): number[] {
  return list.filter((t) => now - t < WINDOW_MS);
}

/**
 * Derive a privacy-safe key from the client IP. Hashed with a daily salt so
 * the raw IP is never retained even in memory beyond the day boundary.
 */
export function deriveAnonymousKey(ip: string, now = new Date()): string {
  const dailySalt = todayKey(now);
  const key = `fitlah-anon-${dailySalt}-${ip}`;
  // FNV-1a style simple non-cryptographic hash (good enough for bucketing;
  // no security dependency — the value is never persisted or logged).
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `a-${h.toString(16)}`;
}

/**
 * Day-rollover reset (in-memory only). Runs in BOTH check and record so that
 * requests recorded earlier the same day are never wiped by a later check.
 */
function ensureDayRollover(now: Date): void {
  const dayKey = todayKey(now);
  if (globalForLimits.__fitlahAnonDayKey !== dayKey) {
    globalForLimits.__fitlahAnonDayKey = dayKey;
    const appState = getAnonAppState();
    appState.totalRequests = 0;
    appState.recentTimestamps = [];
    getAnonWindows().clear();
  }
}

export function checkAnonymousRateLimit(
  key: string,
  now = new Date(),
): AnonymousLimitStatus {
  const env = getEnv();
  const nowMs = now.getTime();
  const windows = getAnonWindows();
  const appState = getAnonAppState();

  ensureDayRollover(now);

  // Prune stale per-IP windows
  for (const [k, w] of windows) {
    if (w.timestamps.length === 0 || nowMs - w.timestamps[w.timestamps.length - 1] > WINDOW_MS) {
      if (nowMs - w.timestamps[w.timestamps.length - 1] > WINDOW_MS) {
        windows.delete(k);
      }
    }
  }

  const state = windows.get(key) ?? { timestamps: [] };
  state.timestamps = pruneTimestamps(state.timestamps, nowMs);

  const appRecent = pruneTimestamps(appState.recentTimestamps, nowMs);
  appState.recentTimestamps = appRecent;

  const perMinuteLimit = env.AI_RATE_LIMIT_PER_MINUTE;
  const appPerMinuteLimit = env.AI_APP_RATE_LIMIT_PER_MINUTE;
  const appDailyLimit = env.AI_APP_DAILY_REQUEST_LIMIT;

  let blockReason: AnonymousBlockReason | null = null;
  if (appState.totalRequests >= appDailyLimit) {
    blockReason = "APP_DAILY_BUDGET_EXCEEDED";
  } else if (appRecent.length >= appPerMinuteLimit) {
    blockReason = "APP_RATE_LIMITED";
  } else if (state.timestamps.length >= perMinuteLimit) {
    blockReason = "IP_RATE_LIMITED";
  }

  const lastMinute = state.timestamps;
  return {
    isExceeded: blockReason !== null,
    blockReason,
    remainingRequests: Math.max(0, appDailyLimit - appState.totalRequests),
    perMinuteLimit,
    requestsLastMinute: lastMinute.length,
  };
}

export function recordAnonymousRequest(key: string, now = new Date()) {
  const nowMs = now.getTime();
  ensureDayRollover(now);
  const windows = getAnonWindows();
  const state = windows.get(key) ?? { timestamps: [] };
  state.timestamps = pruneTimestamps(state.timestamps, nowMs);
  state.timestamps.push(nowMs);
  windows.set(key, state);

  const appState = getAnonAppState();
  appState.totalRequests += 1;
  appState.recentTimestamps.push(nowMs);
}
