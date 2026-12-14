import { privateJson, requireBar } from "@/lib/auth";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const { id } = await params;
    await sql("delete from waitlist where id = $1 and venue_id = $2", [
      id,
      identity.venueId,
    ]);
    return privateJson({ ok: true });
  } catch (error) {
    console.error("DELETE /api/waitlist", error);
    return privateJson({ error: "No se pudo quitar de la lista" }, { status: 500 });
  }
}
