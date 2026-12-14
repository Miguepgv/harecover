import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, tablesBelongToVenue } from "@/lib/data";
import {
  applyTableBlocks,
  clearForeverBlocks,
  setDayBlock,
} from "@/lib/online-data";
import type { OnlineScope } from "@/lib/online";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCOPES = new Set<OnlineScope>(["week", "month", "year", "forever"]);

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = await request.json();

    if (typeof body.table_id === "string" && typeof body.date === "string") {
      if (!(await belongsToVenue("table", body.table_id, identity.venueId))) {
        return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
      }
      await setDayBlock(
        identity.venueId,
        body.table_id,
        body.date.slice(0, 10),
        Boolean(body.blocked),
      );
      return privateJson({ ok: true });
    }

    const tableIds = Array.isArray(body.table_ids)
      ? body.table_ids.filter((id: unknown) => typeof id === "string")
      : [];
    if (!(await tablesBelongToVenue(tableIds, identity.venueId))) {
      return privateJson({ error: "Esas mesas no son de este bar" }, { status: 400 });
    }
    if (body.scope === "clear-forever") {
      await clearForeverBlocks(identity.venueId, tableIds);
      return privateJson({ ok: true });
    }
    if (!body.scope || !SCOPES.has(body.scope)) {
      return privateJson({ error: "Elige dónde copiar el bloqueo" }, { status: 400 });
    }
    await applyTableBlocks(identity.venueId, tableIds, body.scope);
    return privateJson({ ok: true });
  } catch (error) {
    console.error("POST /api/online/blocks", error);
    const message = error instanceof Error ? error.message : "No se pudo bloquear";
    const status = /Elige/.test(message) ? 400 : 500;
    return privateJson({ error: message }, { status });
  }
}
