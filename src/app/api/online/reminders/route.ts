import { privateJson, requireBar } from "@/lib/auth";
import { appOrigin, sendDayReminders } from "@/lib/online-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const result = await sendDayReminders(appOrigin(request), identity.venueId);
    return privateJson(result);
  } catch (error) {
    console.error("POST /api/online/reminders", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudieron enviar" },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return privateJson({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const result = await sendDayReminders(appOrigin(request));
    return privateJson(result);
  } catch (error) {
    console.error("GET /api/online/reminders", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudieron enviar" },
      { status: 500 },
    );
  }
}
