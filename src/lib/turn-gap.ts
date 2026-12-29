import type { Reservation } from "@/lib/types";
import { formatTimeDisplay, timesConflict } from "@/lib/time";

const FREE = new Set(["cancelled", "completed", "no_show"]);

export class TurnGapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TurnGapError";
  }
}

/** Una mesa no admite dos reservas a menos de 2 horas. */
export function turnGapMessage(input: {
  reservations: Reservation[];
  date: string;
  time: string;
  tableIds: string[];
  ignoreId?: string;
  ignoreIds?: string[];
}): string | null {
  const wanted = new Set(input.tableIds);
  if (wanted.size === 0) return null;
  const date = input.date.slice(0, 10);
  const ignored = new Set(input.ignoreIds ?? []);
  if (input.ignoreId) ignored.add(input.ignoreId);
  for (const reservation of input.reservations) {
    if (ignored.has(reservation.id)) continue;
    if (reservation.reservation_date.slice(0, 10) !== date) continue;
    if (FREE.has(reservation.status)) continue;
    if (!timesConflict(reservation.reservation_time, input.time)) continue;
    const sharedIndex = reservation.table_ids.findIndex((id) => wanted.has(id));
    if (sharedIndex < 0) continue;
    const label = reservation.table_labels[sharedIndex] || reservation.table_labels[0] || "";
    const where = label ? `La mesa ${label}` : "Esa mesa";
    return `${where} ya tiene una reserva a las ${formatTimeDisplay(reservation.reservation_time)}. En la misma mesa tienen que pasar 2 horas entre reservas.`;
  }
  return null;
}
