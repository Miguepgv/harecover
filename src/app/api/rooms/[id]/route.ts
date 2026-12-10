import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, deleteRoom, updateRoom } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("room", id, identity.venueId))) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  const body = await request.json();
  const room = await updateRoom(id, body);
  if (!room) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  return privateJson(room);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("room", id, identity.venueId))) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  const ok = await deleteRoom(id);
  if (!ok) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
