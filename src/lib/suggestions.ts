import type {
  CombinationSuggestion,
  DiningTable,
  Reservation,
  TableCombination,
} from "@/lib/types";

export function tablesForParty(
  pax: number,
  tables: DiningTable[],
  combinations: TableCombination[],
) {
  const matching = combinations
    .filter(
      (combo) =>
        combo.table_ids.length >= 2 &&
        combo.min_pax <= pax &&
        pax <= combo.max_pax,
    )
    .sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
  const useful = new Set<string>();
  for (const combo of matching) {
    for (const id of combo.table_ids) useful.add(id);
  }
  for (const table of tables) {
    const min = table.min_seats ?? 1;
    const max = table.seats ?? min;
    if (min <= pax && pax <= max) useful.add(table.id);
  }
  return { matching, useful };
}

function sameTableSet(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((id, index) => id === b[index]);
}

/** Capacidad de las mesas elegidas frente a los comensales de la reserva. */
export function selectionFit(
  pax: number,
  tableIds: string[],
  tables: DiningTable[],
  combinations: TableCombination[],
):
  | { ok: true }
  | {
      ok: false;
      min: number;
      max: number;
      labels: string[];
      reason: "more" | "fewer";
    } {
  if (tableIds.length === 0) return { ok: true };
  const chosen = tables.filter((table) => tableIds.includes(table.id));
  if (chosen.length === 0) return { ok: true };

  const labels = [...chosen]
    .sort((a, b) => a.label.localeCompare(b.label, "es", { numeric: true }))
    .map((table) => table.label);

  const combos = combinations.filter((combo) =>
    sameTableSet(combo.table_ids, tableIds),
  );
  let min: number;
  let max: number;
  if (combos.length > 0) {
    const fitting = combos.find(
      (combo) => combo.min_pax <= pax && pax <= combo.max_pax,
    );
    const combo = fitting ?? combos[0];
    min = combo.min_pax;
    max = combo.max_pax;
  } else if (chosen.length === 1) {
    min = chosen[0].min_seats ?? 1;
    max = chosen[0].seats ?? min;
  } else {
    // Varias mesas sin combinación guardada: se pueden reservar igual.
    return { ok: true };
  }
  if (min > max) {
    const swap = min;
    min = max;
    max = swap;
  }
  if (pax < min) {
    return { ok: false, min, max, labels, reason: "more" };
  }
  if (pax > max) {
    return { ok: false, min, max, labels, reason: "fewer" };
  }
  return { ok: true };
}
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
      reservation.status === "completed" ||
      reservation.status === "no_show"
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
