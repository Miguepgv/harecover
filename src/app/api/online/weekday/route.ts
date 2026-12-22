import { privateJson, requireBar } from "@/lib/auth";
import { applyWeekdayFromDate, loadCalendar } from "@/lib/online-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { date?: string };
    const date = body.date?.slice(0, 10) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return privateJson({ error: "Elige un día" }, { status: 400 });
    }
    await applyWeekdayFromDate(identity.venueId, date);
    const days = await loadCalendar(identity.venueId, date.slice(0, 7));
    return privateJson({ days });
  } catch (error) {
    console.error("POST /api/online/weekday", error);
    return privateJson(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo copiar el horario de ese día",
      },
      { status: 500 },
    );
  }
}
