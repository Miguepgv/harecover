import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, deleteTable, updateTable } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("table", id, identity.venueId))) {
    return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
  }
  const body = await request.json();
  if (
    typeof body.room_id === "string" &&
    !(await belongsToVenue("room", body.room_id, identity.venueId))
  ) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  try {
    const table = await updateTable(id, body);
    if (!table) {
      return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
    }
    return privateJson(table);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo guardar la mesa";
    const status = /ya lo tiene otra mesa/.test(message) ? 409 : 500;
    return privateJson({ error: message }, { status });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("table", id, identity.venueId))) {
    return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
  }
  const ok = await deleteTable(id);
  if (!ok) {
    return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
