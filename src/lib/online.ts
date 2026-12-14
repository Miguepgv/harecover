import type { DiningTable, Reservation, TableCombination } from "@/lib/types";
import {
  formatTimeDisplay,
  shiftForTime,
  timeToMinutes,
  timesConflict,
  todayISODate,
  type ServiceShift,
} from "@/lib/time";

export type OnlineScope = "week" | "month" | "year" | "forever";

export type OnlineShiftRule = {
  weekday: number;
  shift: ServiceShift;
  is_open: boolean;
  opens_at: string;
  closes_at: string;
  slots: string[];
};

export const WEEKDAYS = [
  { weekday: 1, label: "Lunes" },
  { weekday: 2, label: "Martes" },
  { weekday: 3, label: "Miércoles" },
  { weekday: 4, label: "Jueves" },
  { weekday: 5, label: "Viernes" },
  { weekday: 6, label: "Sábado" },
  { weekday: 7, label: "Domingo" },
] as const;

export const DEFAULT_CONFIRM_SUBJECT = "Reserva en {local} el {fecha} a las {hora}";
export const DEFAULT_CONFIRM_BODY = `Hola {nombre},

Tu reserva en {local} está hecha para el {fecha} a las {hora}, {comensales} comensales.

Si necesitas cambiar algo, responde a este correo.`;

export const DEFAULT_DAY_SUBJECT = "Confirma tu reserva de hoy en {local}";
export const DEFAULT_DAY_BODY = `Hola {nombre},

Hoy tienes reserva en {local} a las {hora}, {comensales} comensales.

Confirma que vienes:
{confirmar}`;

export const DEFAULT_REVIEW_SUBJECT = "¿Qué tal tu visita a {local}?";
export const DEFAULT_REVIEW_BODY = `Hola {nombre},

Gracias por venir a {local} el {fecha}.

Si te apetece, puedes dejar tu opinión:
{valorar}`;

export const DEFAULT_PRIVACY = `Política de privacidad: los datos de esta reserva se usan solo para gestionar tu mesa en {local}. Si quieres que los borremos, responde a este correo.`;

export function isoWeekday(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = date.getDay();
  return weekday === 0 ? 7 : weekday;
}

export function phoneOnlyMessage(shift: ServiceShift, cutoff: string) {
  const service = shift === "day" ? "mediodía" : "la noche";
  return `Para reservar para ${service} a partir de las ${formatTimeDisplay(cutoff)}, solo por teléfono.`;
}

export function madridClockMinutes(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

export function madridToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatSpanishDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function datesForScope(
  scope: Exclude<OnlineScope, "forever">,
  today = todayISODate(),
): string[] {
  const [year, month, day] = today.split("-").map(Number);
  const anchor = new Date(year, month - 1, day);
  let from: Date;
  let to: Date;
  if (scope === "week") {
    const weekday = isoWeekday(today);
    from = new Date(anchor);
    from.setDate(anchor.getDate() - (weekday - 1));
    to = new Date(from);
    to.setDate(from.getDate() + 6);
  } else if (scope === "month") {
    from = new Date(year, month - 1, 1);
    to = new Date(year, month, 0);
  } else {
    from = new Date(year, 0, 1);
    to = new Date(year, 11, 31);
  }
  const dates: string[] = [];
  for (const cursor = new Date(from); cursor <= to; cursor.setDate(cursor.getDate() + 1)) {
    dates.push(todayISODate(cursor));
  }
  return dates;
}

function minutesToTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Cada 30 minutos entre la hora de apertura y la de cierre, dentro del turno. */
export function slotsInWindow(
  opens: string,
  closes: string,
  shift: ServiceShift,
): string[] {
  let start = timeToMinutes(opens);
  let end = timeToMinutes(closes);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  start = Math.ceil(start / 30) * 30;
  end = Math.floor(end / 30) * 30;
  const slots: string[] = [];
  for (let minute = start; minute <= end; minute += 30) {
    const slot = minutesToTime(minute);
    if (shiftForTime(slot) === shift) slots.push(slot);
  }
  return slots;
}

export function defaultShiftRules(): OnlineShiftRule[] {
  const rules: OnlineShiftRule[] = [];
  for (const day of WEEKDAYS) {
    rules.push({
      weekday: day.weekday,
      shift: "day",
      is_open: false,
      opens_at: "13:00",
      closes_at: "16:30",
      slots: slotsInWindow("13:00", "16:30", "day"),
    });
    rules.push({
      weekday: day.weekday,
      shift: "night",
      is_open: false,
      opens_at: "20:00",
      closes_at: "23:00",
      slots: slotsInWindow("20:00", "23:00", "night"),
    });
  }
  return rules;
}

export function fillTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

const CLOSED = new Set(["cancelled", "completed", "no_show"]);

/** Mesa suelta que cubre los comensales. Si no hay, una combinación libre. */
export function canSeatPax(
  tables: DiningTable[],
  combinations: TableCombination[],
  pax: number,
  blockedIds: string[] = [],
): boolean {
  const blocked = new Set(blockedIds);
  const single = tables.some((table) => {
    if (blocked.has(table.id)) return false;
    const min = table.min_seats ?? 1;
    const max = table.seats ?? min;
    return min <= pax && pax <= max;
  });
  if (single) return true;
  return combinations.some(
    (combo) =>
      combo.table_ids.length >= 2 &&
      combo.min_pax <= pax &&
      pax <= combo.max_pax &&
      combo.table_ids.every((id) => !blocked.has(id)),
  );
}

export function assignOnlineTables(input: {
  pax: number;
  tables: DiningTable[];
  combinations: TableCombination[];
  reservations: Reservation[];
  date: string;
  time: string;
  blockedIds: string[];
}): string[] | null {
  const blocked = new Set(input.blockedIds);
  const busy = new Set<string>();
  for (const reservation of input.reservations) {
    if (reservation.reservation_date !== input.date) continue;
    if (CLOSED.has(reservation.status)) continue;
    if (!timesConflict(reservation.reservation_time, input.time)) continue;
    for (const id of reservation.table_ids) busy.add(id);
  }
  const free = (id: string) => !blocked.has(id) && !busy.has(id);

  const singles = input.tables
    .filter((table) => {
      const min = table.min_seats ?? 1;
      const max = table.seats ?? min;
      return free(table.id) && min <= input.pax && input.pax <= max;
    })
    .sort((a, b) => {
      const spanA = (a.seats ?? 0) - (a.min_seats ?? 1);
      const spanB = (b.seats ?? 0) - (b.min_seats ?? 1);
      if (spanA !== spanB) return spanA - spanB;
      const slackA = (a.seats ?? 0) - input.pax;
      const slackB = (b.seats ?? 0) - input.pax;
      if (slackA !== slackB) return slackA - slackB;
      return a.label.localeCompare(b.label, "es", { numeric: true });
    });
  if (singles[0]) return [singles[0].id];

  const combos = input.combinations
    .filter((combo) => combo.table_ids.length >= 2)
    .filter((combo) => combo.min_pax <= input.pax && input.pax <= combo.max_pax)
    .filter((combo) => combo.table_ids.every((id) => free(id)))
    .sort((a, b) => {
      if (a.table_ids.length !== b.table_ids.length) {
        return a.table_ids.length - b.table_ids.length;
      }
      const spanA = a.max_pax - a.min_pax;
      const spanB = b.max_pax - b.min_pax;
      if (spanA !== spanB) return spanA - spanB;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.name.localeCompare(b.name, "es", { numeric: true });
    });
  return combos[0]?.table_ids ?? null;
}
