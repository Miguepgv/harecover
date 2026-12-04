import { privateJson } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Auth is temporarily open; logout is a no-op. */
export async function POST() {
  return privateJson({ ok: true, mode: "open" });
}
