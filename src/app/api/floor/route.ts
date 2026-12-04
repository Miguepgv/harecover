import { requireViewer, privateJson } from "@/lib/auth";
import { getFloorState } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const venueId = new URL(request.url).searchParams.get("venue");
    const floor = await getFloorState(venueId);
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
