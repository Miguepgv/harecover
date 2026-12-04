import { requireViewer, privateJson } from "@/lib/auth";
import { getFloorState } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const floor = await getFloorState();
  return privateJson(floor);
}
