import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, swapReservationTables } from "@/lib/data";
import { TurnGapError } from "@/lib/turn-gap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json()) as {
    reservation_id?: string;
    from_table_id?: string;
    to_table_id?: string;
  };
  const reservationId = body.reservation_id ?? "";
  const fromTableId = body.from_table_id ?? "";
  const toTableId = body.to_table_id ?? "";
  if (!reservationId || !fromTableId || !toTableId) {
    return privateJson({ error: "Faltan las mesas para intercambiar" }, { status: 400 });
  }
  if (!(await belongsToVenue("reservation", reservationId, identity.venueId))) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }

  try {
    const result = await swapReservationTables({
      venueId: identity.venueId,
      reservationId,
      fromTableId,
      toTableId,
    });
    return privateJson(result);
  } catch (error) {
    if (error instanceof TurnGapError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    const message =
      error instanceof Error ? error.message : "No se pudo intercambiar las mesas";
    const status = /no encontrada/.test(message) ? 404 : 400;
    return privateJson({ error: message }, { status });
  }
}
