import { clearStaffSessionCookie, privateJson } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  return privateJson(
    { ok: true },
    {
      headers: {
        "set-cookie": clearStaffSessionCookie(),
      },
    },
  );
}
