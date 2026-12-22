import { privateJson, requireBar } from "@/lib/auth";
import {
  belongsToVenue,
  deleteReservation,
  setGuestConfirmed,
  tablesBelongToVenue,
  updateReservation,
} from "@/lib/data";
import { sendReviewEmailForReservation } from "@/lib/online-data";
import { isQuarterHour } from "@/lib/time";
import { TurnGapError } from "@/lib/turn-gap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("reservation", id, identity.venueId))) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }
  const body = await request.json();
  if (
    body.reservation_date != null &&
    !/^\d{4}-\d{2}-\d{2}$/.test(String(body.reservation_date).slice(0, 10))
  ) {
    return privateJson({ error: "El día no es válido" }, { status: 400 });
  }
  if (body.reservation_date != null) {
    body.reservation_date = String(body.reservation_date).slice(0, 10);
  }
  if (
    body.reservation_time != null &&
    !isQuarterHour(String(body.reservation_time))
  ) {
    return privateJson(
      { error: "La hora tiene que ser en punto, y cuarto, y media o menos cuarto" },
      { status: 400 },
    );
  }
  const tableIds = Array.isArray(body.table_ids)
    ? body.table_ids.filter((tableId: unknown) => typeof tableId === "string")
    : [];
  if (
    tableIds.length > 0 &&
    !(await tablesBelongToVenue(tableIds, identity.venueId))
  ) {
    return privateJson({ error: "Esas mesas no son de este bar" }, { status: 400 });
  }
  if (
    typeof body.preferred_table_id === "string" &&
    body.preferred_table_id &&
    !(await tablesBelongToVenue([body.preferred_table_id], identity.venueId))
  ) {
    return privateJson({ error: "Esa mesa no es de este bar" }, { status: 400 });
  }
  try {
    if (typeof body.guest_confirmed === "boolean") {
      await setGuestConfirmed(id, body.guest_confirmed);
    }
    const reservation = await updateReservation(id, body);
    if (!reservation) {
      return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
    }
    const reviewMail =
      body.status === "completed"
        ? await sendReviewEmailForReservation(identity.venueId, id)
        : { sent: false, skipped: true };
    return privateJson({ ...reservation, reviewMail });
  } catch (error) {
    if (error instanceof TurnGapError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("reservation", id, identity.venueId))) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }
  const ok = await deleteReservation(id);
  if (!ok) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
