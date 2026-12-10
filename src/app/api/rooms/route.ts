import { privateJson, requireBar } from "@/lib/auth";
import { createRoom } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { name?: string };
    const room = await createRoom(body.name ?? "Nuevo salón", identity.venueId);
    return privateJson(room, { status: 201 });
  } catch (error) {
    console.error("POST /api/rooms", error);
    return privateJson(
      {
        error: "room_create_failed",
        message:
          error instanceof Error ? error.message : "Error al crear salón",
      },
      { status: 500 },
    );
  }
}
