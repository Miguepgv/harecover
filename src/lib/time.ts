export function todayISODate(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function normalizeTime(value: string): string {
  const [h = "00", m = "00"] = value.split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

export function timeToMinutes(value: string): number {
  const normalized = normalizeTime(value);
  const [h, m] = normalized.split(":").map(Number);
  return h * 60 + m;
}

/** Two bookings conflict if they are within this window on the same tables. */
export const TURNOVER_MINUTES = 120;

export function timesConflict(
  a: string,
  b: string,
  windowMinutes = TURNOVER_MINUTES,
): boolean {
  return Math.abs(timeToMinutes(a) - timeToMinutes(b)) < windowMinutes;
}

export function formatTimeDisplay(value: string): string {
  return normalizeTime(value).slice(0, 5);
}
