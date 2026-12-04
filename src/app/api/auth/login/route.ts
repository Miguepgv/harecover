import {
  privateJson,
  signStaffToken,
  staffSessionCookie,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const code = process.env.STAFF_ACCESS_CODE?.trim();
  if (!code) {
    return privateJson(
      {
        error: "staff_code_unset",
        message: "No hay STAFF_ACCESS_CODE configurado.",
      },
      { status: 400 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
  };
  const provided = body.code?.trim() ?? "";
  if (!provided || provided !== code) {
    return privateJson({ error: "invalid_code" }, { status: 401 });
  }

  const token = signStaffToken(code);
  return privateJson(
    { ok: true },
    {
      status: 200,
      headers: {
        "set-cookie": staffSessionCookie(token),
      },
    },
  );
}
