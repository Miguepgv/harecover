import { privateJson } from "@/lib/auth";
import { confirmReservationToken } from "@/lib/online-data";
import { formatSpanishDate } from "@/lib/online";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const result = await confirmReservationToken(token);
  if (!result.ok) {
    return privateJson(
      { error: "Este enlace ya no vale. La reserva no está pendiente." },
      { status: 404 },
    );
  }
  return privateJson({
    ok: true,
    venue: result.venue,
    guest_name: result.guest_name,
    fecha: result.date ? formatSpanishDate(result.date) : "",
    time: result.time,
  });
}
