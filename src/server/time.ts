const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string | null, fallback = "Asia/Kuala_Lumpur"): string {
  if (tz && isValidTimezone(tz)) {
    return tz;
  }
  return isValidTimezone(fallback) ? fallback : "Asia/Kuala_Lumpur";
}

/**
 * Returns the local calendar date (YYYY-MM-DD) for a given instant in a given IANA timezone.
 * Correctly handles midnight boundaries and DST transitions.
 */
export function formatDateInTimezone(date: Date, timeZone: string): string {
  const safeTz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error(`Failed to format date in timezone ${safeTz}`);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a calendar date YYYY-MM-DD by deltaDays using UTC noon arithmetic
 * so DST transitions never skip or repeat a day.
 */
export function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  if (!DATE_RE.test(dateStr)) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  utcNoon.setUTCDate(utcNoon.getUTCDate() + deltaDays);

  const yy = utcNoon.getUTCFullYear();
  const mm = String(utcNoon.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utcNoon.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

/**
 * Infers default meal type from current hour in the user's timezone.
 */
export function inferMealTypeForInstant(
  date: Date,
  timeZone: string,
): "breakfast" | "lunch" | "dinner" | "snack" {
  const safeTz = normalizeTimezone(timeZone);
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTz,
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const hour = Number.parseInt(hourStr, 10);

  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}
