import { privateJson, requireBar } from "@/lib/auth";
import { sendReviewEmails } from "@/lib/online-data";
import { todayISODate, type ServiceShift } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { date?: string; shift?: ServiceShift | "day" };
    const date = body.date || todayISODate();
    const shift = body.shift === "day" || body.shift === "night" ? body.shift : undefined;
    const result = await sendReviewEmails(identity.venueId, date, shift);
    return privateJson(result);
  } catch (error) {
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo enviar" },
      { status: 400 },
    );
  }
}
