import { privateJson, requireBar } from "@/lib/auth";
import {
  clearDateShifts,
  loadCalendar,
  saveDateShift,
  saveDateSlots,
} from "@/lib/online-data";
import type { ServiceShift } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as {
      date?: string;
      shift?: ServiceShift;
      is_open?: boolean;
      slots?: unknown;
      clear?: boolean;
    };
    const date = body.date?.slice(0, 10) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return privateJson({ error: "Elige un día" }, { status: 400 });
    }
    if (body.clear) {
      await clearDateShifts(identity.venueId, date);
    } else if (
      (body.shift === "day" || body.shift === "night") &&
      Array.isArray(body.slots)
    ) {
      const slots = body.slots.filter((slot): slot is string => typeof slot === "string");
      await saveDateSlots(identity.venueId, date, body.shift, slots);
    } else if (body.shift === "day" || body.shift === "night") {
      await saveDateShift(identity.venueId, date, body.shift, Boolean(body.is_open));
    } else {
      return privateJson({ error: "Elige el turno" }, { status: 400 });
    }
    const days = await loadCalendar(identity.venueId, date.slice(0, 7));
    return privateJson({ days });
  } catch (error) {
    console.error("POST /api/online/day", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo guardar el día" },
      { status: 500 },
    );
  }
}
