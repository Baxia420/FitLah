import { beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/server/env";
import {
  checkAnonymousRateLimit,
  deriveAnonymousKey,
  recordAnonymousRequest,
} from "@/server/domain/anonymous-limits";

function resetLimiterState() {
  const g = globalThis as unknown as {
    __fitlahAnonWindows?: Map<string, unknown>;
    __fitlahAnonAppState?: unknown;
    __fitlahAnonDayKey?: string;
  };
  delete g.__fitlahAnonWindows;
  delete g.__fitlahAnonAppState;
  delete g.__fitlahAnonDayKey;
  resetEnvCache();
}

describe("anonymous in-memory rate limiter (competition edition)", () => {
  beforeEach(() => {
    resetLimiterState();
    process.env.AI_RATE_LIMIT_PER_MINUTE = "3";
    process.env.AI_APP_RATE_LIMIT_PER_MINUTE = "5";
    process.env.AI_APP_DAILY_REQUEST_LIMIT = "10";
    resetEnvCache();
  });

  it("derives privacy-safe keys that differ per IP but not per call", () => {
    const a1 = deriveAnonymousKey("1.2.3.4");
    const a2 = deriveAnonymousKey("1.2.3.4");
    const b = deriveAnonymousKey("5.6.7.8");
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(a1).not.toContain("1.2.3.4"); // raw IP never embedded
  });

  it("blocks the 4th request in a minute for the same anonymous key", () => {
    const key = deriveAnonymousKey("9.9.9.9");
    for (let i = 0; i < 3; i++) {
      const status = checkAnonymousRateLimit(key);
      expect(status.isExceeded).toBe(false);
      recordAnonymousRequest(key);
    }
    const fourth = checkAnonymousRateLimit(key);
    expect(fourth.isExceeded).toBe(true);
    expect(fourth.blockReason).toBe("IP_RATE_LIMITED");
  });

  it("does not rate-limit a different anonymous key below app limits", () => {
    const keyA = deriveAnonymousKey("9.9.9.9");
    for (let i = 0; i < 3; i++) recordAnonymousRequest(keyA);

    const keyB = deriveAnonymousKey("10.10.10.10");
    const statusB = checkAnonymousRateLimit(keyB);
    expect(statusB.isExceeded).toBe(false); // app per-minute is 5, only 3 used
  });

  it("enforces the app-wide per-minute limit across different IPs", () => {
    for (let i = 0; i < 5; i++) {
      recordAnonymousRequest(deriveAnonymousKey(`ip-${i}`));
    }
    const fresh = checkAnonymousRateLimit(deriveAnonymousKey("another-ip"));
    expect(fresh.isExceeded).toBe(true);
    expect(fresh.blockReason).toBe("APP_RATE_LIMITED");
  });

  it("enforces the app-wide daily budget", () => {
    const key = deriveAnonymousKey("11.11.11.11");
    for (let i = 0; i < 10; i++) {
      recordAnonymousRequest(deriveAnonymousKey(`budget-ip-${i}`));
    }
    const status = checkAnonymousRateLimit(key);
    expect(status.isExceeded).toBe(true);
    expect(status.blockReason).toBe("APP_DAILY_BUDGET_EXCEEDED");
  });
});
