import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, createTable } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const body = await request.json();
  if (!body.room_id) {
    return privateJson({ error: "room_id obligatorio" }, { status: 400 });
  }
  if (!(await belongsToVenue("room", body.room_id, identity.venueId))) {
    return privateJson({ error: "Salón no encontrado" }, { status: 404 });
  }
  const table = await createTable(body);
  return privateJson(table, { status: 201 });
}
