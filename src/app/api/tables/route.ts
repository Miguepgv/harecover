import { requireViewer, privateJson } from "@/lib/auth";
import { createTable } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = await request.json();
  if (!body.room_id) {
    return privateJson({ error: "room_id obligatorio" }, { status: 400 });
  }
  const table = await createTable(body);
  return privateJson(table, { status: 201 });
}
