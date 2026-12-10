import { requireViewer, privateJson } from "@/lib/auth";
import { deleteReservation, updateReservation } from "@/lib/data";
import { isQuarterHour } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  const body = await request.json();
  if (
    body.reservation_time != null &&
    !isQuarterHour(String(body.reservation_time))
  ) {
    return privateJson(
      { error: "La hora tiene que ser en punto, y cuarto, y media o menos cuarto" },
      { status: 400 },
    );
  }
  const reservation = await updateReservation(id, body);
  if (!reservation) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }
  return privateJson(reservation);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  const ok = await deleteReservation(id);
  if (!ok) {
    return privateJson({ error: "Reserva no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
