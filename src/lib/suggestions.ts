import type {
  CombinationSuggestion,
  Reservation,
  TableCombination,
} from "@/lib/types";
import { timesConflict } from "@/lib/time";

export function suggestCombinations(params: {
  pax: number;
  combinations: TableCombination[];
  reservations: Reservation[];
  date: string;
  time: string;
  ignoreReservationId?: string;
  preferredTableId?: string | null;
}): CombinationSuggestion[] {
  const {
    pax,
    combinations,
    reservations,
    date,
    time,
    ignoreReservationId,
    preferredTableId,
  } = params;

  const busyTableIds = new Set<string>();
  for (const reservation of reservations) {
    if (reservation.id === ignoreReservationId) continue;
    if (reservation.reservation_date !== date) continue;
    if (
      reservation.status === "cancelled" ||
      reservation.status === "completed"
    ) {
      continue;
    }
    if (!timesConflict(reservation.reservation_time, time)) continue;
    for (const tableId of reservation.table_ids) {
      busyTableIds.add(tableId);
    }
  }

  const matching = combinations
    .filter((c) => c.min_pax <= pax && pax <= c.max_pax)
    .sort((a, b) => {
      if (preferredTableId) {
        const aPref = a.table_ids.includes(preferredTableId) ? 0 : 1;
        const bPref = b.table_ids.includes(preferredTableId) ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
      }
      if (a.priority !== b.priority) return a.priority - b.priority;
      const aSpan = a.max_pax - a.min_pax;
      const bSpan = b.max_pax - b.min_pax;
      if (aSpan !== bSpan) return aSpan - bSpan;
      return a.table_ids.length - b.table_ids.length;
    });

  return matching.map((combination) => {
    const conflict = combination.table_ids.some((id) => busyTableIds.has(id));
    return {
      combination,
      available: !conflict,
      reason: conflict ? "Ocupada en ese horario" : undefined,
    };
  });
}

export function pickBestCombination(
  suggestions: CombinationSuggestion[],
): TableCombination | null {
  return suggestions.find((s) => s.available)?.combination ?? null;
}
