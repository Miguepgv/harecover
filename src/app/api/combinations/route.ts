import { requireViewer, privateJson } from "@/lib/auth";
import { createCombination, joinTablesAsCombination } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = await request.json();

  if (body.action === "join" && Array.isArray(body.table_ids)) {
    const combo = await joinTablesAsCombination(body.table_ids);
    if (!combo) {
      return privateJson(
        { error: "Selecciona al menos dos mesas" },
        { status: 400 },
      );
    }
    return privateJson(combo, { status: 201 });
  }

  if (
    !body.name ||
    !Array.isArray(body.table_ids) ||
    body.table_ids.length === 0
  ) {
    return privateJson({ error: "Datos incompletos" }, { status: 400 });
  }

  const combo = await createCombination({
    name: body.name,
    min_pax: Number(body.min_pax),
    max_pax: Number(body.max_pax),
    table_ids: body.table_ids,
    priority: body.priority,
  });
  return privateJson(combo, { status: 201 });
}
