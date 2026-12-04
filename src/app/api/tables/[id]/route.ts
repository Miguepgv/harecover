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
  const table = await updateTable(id, body);
  if (!table) {
    return privateJson({ error: "Mesa no encontrada" }, { status: 404 });
  }
  return privateJson(table);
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
