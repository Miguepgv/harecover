import { clearVenueSessionCookie, privateJson, requireViewer } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const response = privateJson({ ok: true });
  response.headers.set("set-cookie", clearVenueSessionCookie());
  return response;
}
