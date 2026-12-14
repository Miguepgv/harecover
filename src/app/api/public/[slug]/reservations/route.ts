import { privateJson } from "@/lib/auth";
import { appOrigin, createOnlineReservation } from "@/lib/online-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params;
    const body = await request.json();
    const result = await createOnlineReservation(
      {
        slug,
        date: String(body.reservation_date ?? ""),
        time: String(body.reservation_time ?? ""),
        guest_name: String(body.guest_name ?? ""),
        phone: body.phone ? String(body.phone) : "",
        email: String(body.email ?? ""),
        pax: Number(body.pax),
        notes: body.notes ? String(body.notes) : "",
      },
      appOrigin(request),
    );
    return privateJson(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo reservar";
    const status = /no existe/.test(message)
      ? 404
      : /correo|nombre|comensales|abierta|disponible|teléfono|2 horas/.test(message)
        ? 400
        : 500;
    if (status === 500) console.error("POST /api/public/reservations", error);
    return privateJson({ error: message }, { status });
  }
}
