import { privateJson, requireBar } from "@/lib/auth";
import { getFloorState } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const url = new URL(request.url);
    const date = url.searchParams.get("date");
    const shiftParam = url.searchParams.get("shift");
    const shift = shiftParam === "day" || shiftParam === "night" ? shiftParam : null;
    const floor = await getFloorState(identity.venueId, date, shift);
    return privateJson(floor);
  } catch (error) {
    console.error("GET /api/floor", error);
    return privateJson(
      {
        error: "floor_load_failed",
        message:
          error instanceof Error ? error.message : "Error al cargar el plano",
      },
      { status: 500 },
    );
  }
}
