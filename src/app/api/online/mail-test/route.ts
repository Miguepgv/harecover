import { privateJson, requireBar } from "@/lib/auth";
import { getVenue } from "@/lib/data";
import { sendTestMail } from "@/lib/online-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const venue = await getVenue(identity.venueId);
    const result = await sendTestMail(
      identity.venueId,
      venue?.name ?? "el local",
    );
    if (!result.sent) {
      return privateJson(
        { sent: false, to: result.to, error: result.reason },
        { status: 400 },
      );
    }
    return privateJson({ sent: true, to: result.to });
  } catch (error) {
    console.error("POST /api/online/mail-test", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo enviar la prueba" },
      { status: 500 },
    );
  }
}
