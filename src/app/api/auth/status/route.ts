import { authStatus, privateJson } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return privateJson(authStatus(request));
}
