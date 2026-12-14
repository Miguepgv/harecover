import { privateJson, requireBar } from "@/lib/auth";
import { saveOnlineCutoffs } from "@/lib/online-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { day?: string; night?: string };
    const cutoff = await saveOnlineCutoffs(identity.venueId, body);
    return privateJson({ cutoff });
  } catch (error) {
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo guardar" },
      { status: 400 },
    );
  }
}
