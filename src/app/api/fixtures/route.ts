import { requireViewer, privateJson } from "@/lib/auth";
import { createFloorFixture } from "@/lib/data";
import type { FloorFixtureKind } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set<FloorFixtureKind>(["wall", "column", "label"]);

export async function POST(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const body = await request.json();
    if (!body.room_id || !KINDS.has(body.kind)) {
      return privateJson({ error: "Datos incompletos" }, { status: 400 });
    }
    const fixture = await createFloorFixture({
      room_id: body.room_id,
      kind: body.kind,
      x: body.x,
      y: body.y,
      text: body.text,
    });
    return privateJson(fixture, { status: 201 });
  } catch (error) {
    console.error("POST /api/fixtures", error);
    return privateJson(
      {
        error:
          error instanceof Error ? error.message : "No se pudo crear la pieza",
      },
      { status: 500 },
    );
  }
}
