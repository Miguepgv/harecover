import { privateJson, requireBar } from "@/lib/auth";
import {
  createCombination,
  joinTablesAsCombination,
  tablesBelongToVenue,
} from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = await request.json();
    const tableIds = Array.isArray(body.table_ids)
      ? body.table_ids.filter((id: unknown) => typeof id === "string")
      : [];

    if (tableIds.length > 0 && !(await tablesBelongToVenue(tableIds, identity.venueId))) {
      return privateJson({ error: "Esas mesas no son de este bar" }, { status: 400 });
    }

    if (body.action === "join" && Array.isArray(body.table_ids)) {
      const combo = await joinTablesAsCombination(tableIds, identity.venueId);
      if (!combo) {
        return privateJson(
          { error: "Selecciona al menos dos mesas" },
          { status: 400 },
        );
      }
      return privateJson(combo, { status: 201 });
    }

    if (!body.name || tableIds.length < 2) {
      return privateJson(
        { error: "Una combinación necesita al menos dos mesas" },
        { status: 400 },
      );
    }

    const combo = await createCombination({
      name: body.name,
      min_pax: Number(body.min_pax),
      max_pax: Number(body.max_pax),
      table_ids: tableIds,
      priority: body.priority,
      venue_id: identity.venueId,
    });
    return privateJson(combo, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "Ya existe") {
      return privateJson(
        { error: "Ya existe", message: "Ya existe" },
        { status: 409 },
      );
    }
    console.error("POST /api/combinations", error);
    return privateJson(
      {
        error: "combination_create_failed",
        message:
          error instanceof Error
            ? error.message
            : "Error al crear combinación",
      },
      { status: 500 },
    );
  }
}
