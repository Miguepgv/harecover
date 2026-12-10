import { requireViewer, privateJson } from "@/lib/auth";
import { deleteTable, updateTable } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  const body = await request.json();
  try {
    const table = await updateTable(id, body);
    if (!table) {
      return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
    }
    return privateJson(table);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo guardar la mesa";
    const status = /ya lo tiene otra mesa/.test(message) ? 409 : 500;
    return privateJson({ error: message }, { status });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  const ok = await deleteTable(id);
  if (!ok) {
    return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
  }
  return privateJson({ ok: true });
}
