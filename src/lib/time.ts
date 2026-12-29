export function todayISODate(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Move a YYYY-MM-DD date by whole days in local time. */
export function shiftISODate(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return todayISODate(new Date(year, month - 1, day + days));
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

/** Mediodía hasta las 17:00 en España. A partir de esa hora, noche. */
export function currentServiceShift(now = new Date()): ServiceShift {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute >= NIGHT_START_MINUTES ? "night" : "day";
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

/** Current Madrid time, rounded to the nearest bookable quarter hour. */
export function currentQuarterHour(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  const rounded = Math.min(Math.round((hour * 60 + minute) / 15) * 15, 23 * 60 + 45);
  const nextHour = Math.floor(rounded / 60);
  const nextMinute = rounded % 60;
  return `${String(nextHour).padStart(2, "0")}:${String(nextMinute).padStart(2, "0")}`;
}
