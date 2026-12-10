import { privateJson, requireBar } from "@/lib/auth";
import { belongsToVenue, deleteCombination } from "@/lib/data";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("combination", id, identity.venueId))) {
    return privateJson({ error: "Combinación no encontrada" }, { status: 404 });
  }
  const body = await request.json();
  const rows = await sql(
    `update table_combinations set
      name = coalesce($2, name),
      min_pax = coalesce($3, min_pax),
      max_pax = coalesce($4, max_pax),
      priority = coalesce($5, priority)
     where id = $1
     returning *`,
    [
      id,
      body.name ?? null,
      body.min_pax ?? null,
      body.max_pax ?? null,
      body.priority ?? null,
    ],
  );
  if (rows.length === 0) {
    return privateJson({ error: "Combinación no encontrada" }, { status: 404 });
  }
  return privateJson(rows[0]);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireBar(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  if (!(await belongsToVenue("combination", id, identity.venueId))) {
    return privateJson({ error: "Combinación no encontrada" }, { status: 404 });
  }
  const ok = await deleteCombination(id);
  if (!ok) {
    return privateJson({ error: "Combinación no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
