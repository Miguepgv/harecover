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

/** Lunch ends and dinner starts at 17:00. */
export const NIGHT_START_MINUTES = 17 * 60;

export type ServiceShift = "day" | "night";

export function shiftForTime(value: string): ServiceShift {
  return timeToMinutes(value) >= NIGHT_START_MINUTES ? "night" : "day";
}

export function shiftLabel(shift: ServiceShift) {
  return shift === "day" ? "Día" : "Noche";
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

/** Bookings only land on :00, :15, :30 and :45. */
export function isQuarterHour(value: string): boolean {
  return timeToMinutes(value) % 15 === 0;
}
