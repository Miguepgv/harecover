import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, deleteFloorFixture, updateFloorFixture } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("fixture", id, identity.venueId))) {
    return privateJson({ error: "Pieza no encontrada" }, { status: 404 });
  }
  const body = await request.json();
  const fixture = await updateFloorFixture(id, {
    text: typeof body.text === "string" ? body.text : undefined,
    x: body.x,
    y: body.y,
    width: body.width,
    height: body.height,
  });
  if (!fixture) {
    return privateJson({ error: "Pieza no encontrada" }, { status: 404 });
  }
  return privateJson(fixture);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("fixture", id, identity.venueId))) {
    return privateJson({ error: "Pieza no encontrada" }, { status: 404 });
  }
  const ok = await deleteFloorFixture(id);
  if (!ok) {
    return privateJson({ error: "Pieza no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
