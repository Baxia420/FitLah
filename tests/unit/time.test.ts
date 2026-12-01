import { describe, expect, it } from "vitest";
import {
  formatDateInTimezone,
  isValidCalendarDate,
  shiftCalendarDate,
} from "@/server/time";

describe("timezone and calendar date boundaries", () => {
  it("handles Asia/Kuala_Lumpur (UTC+8) midnight boundary accurately", () => {
    // 2026-12-01 15:59:59 UTC == 2026-12-01 23:59:59 MYT
    const justBeforeMidnight = new Date("2026-12-01T15:59:59Z");
    // 2026-12-01 16:00:00 UTC == 2026-12-02 00:00:00 MYT
    const exactMidnight = new Date("2026-12-01T16:00:00Z");

    expect(formatDateInTimezone(justBeforeMidnight, "Asia/Kuala_Lumpur")).toBe("2026-12-01");
    expect(formatDateInTimezone(exactMidnight, "Asia/Kuala_Lumpur")).toBe("2026-12-02");
  });

  it("handles DST spring-forward and fall-back transitions without skipping dates", () => {
    // US Eastern DST spring forward on 2026-03-08
    const dstSpring = new Date("2026-03-08T07:30:00Z"); // 03:30 EDT
    expect(formatDateInTimezone(dstSpring, "America/New_York")).toBe("2026-03-08");
    expect(shiftCalendarDate("2026-03-08", -1)).toBe("2026-03-07");
    expect(shiftCalendarDate("2026-03-08", 1)).toBe("2026-03-09");

    // US Eastern DST fall back on 2026-11-01
    const dstFall = new Date("2026-11-01T05:30:00Z"); // 01:30 EDT/EST
    expect(formatDateInTimezone(dstFall, "America/New_York")).toBe("2026-11-01");
    expect(shiftCalendarDate("2026-11-01", -1)).toBe("2026-10-31");
    expect(shiftCalendarDate("2026-11-01", 1)).toBe("2026-11-02");
  });

  it("validates calendar dates strictly", () => {
    expect(isValidCalendarDate("2026-12-01")).toBe(true);
    expect(isValidCalendarDate("2026-02-29")).toBe(false);
    expect(isValidCalendarDate("2024-02-29")).toBe(true);
    expect(isValidCalendarDate("not-a-date")).toBe(false);
  });
});
