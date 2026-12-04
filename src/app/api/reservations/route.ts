import { requireViewer, privateJson } from "@/lib/auth";
import { createReservation, getFloorState, getReservationsForDate } from "@/lib/data";
import { suggestCombinations } from "@/lib/suggestions";
import { todayISODate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date") || todayISODate();
  const suggest = searchParams.get("suggest");
  const pax = Number(searchParams.get("pax") || "0");
  const time = searchParams.get("time") || "20:00";
  const preferred = searchParams.get("preferred_table_id");

  const reservations = await getReservationsForDate(date);

  if (suggest === "1" && pax > 0) {
    const floor = await getFloorState();
    const suggestions = suggestCombinations({
      pax,
      combinations: floor.combinations,
      reservations,
      date,
      time,
      preferredTableId: preferred,
    });
    return privateJson({ reservations, suggestions });
  }

  return privateJson({ reservations });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const body = await request.json();
  if (!body.guest_name || !body.reservation_date || !body.reservation_time) {
    return privateJson({ error: "Faltan datos" }, { status: 400 });
  }
  if (!body.pax || Number(body.pax) < 1) {
    return privateJson({ error: "Pax inválido" }, { status: 400 });
  }

  const reservation = await createReservation({
    reservation_date: body.reservation_date,
    reservation_time: body.reservation_time,
    guest_name: body.guest_name,
    phone: body.phone,
    pax: Number(body.pax),
    notes: body.notes,
    preferred_table_id: body.preferred_table_id,
    table_ids: body.table_ids,
    auto_assign: body.auto_assign !== false,
  });

  return privateJson(reservation, { status: 201 });
}
