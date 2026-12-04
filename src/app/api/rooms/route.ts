import { requireViewer, privateJson } from "@/lib/auth";
import { createRoom } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as { name?: string };
  const room = await createRoom(body.name ?? "Nuevo salón");
  return privateJson(room, { status: 201 });
}
