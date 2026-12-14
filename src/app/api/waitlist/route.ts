import { privateJson, requireBar } from "@/lib/auth";
import { sql } from "@/lib/db";
import { todayISODate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WaitRow = {
  id: string;
  guest_name: string;
  phone: string | null;
  pax: number;
  notes: string | null;
  created_at: string;
};

export async function GET(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const date = new URL(request.url).searchParams.get("date") || todayISODate();
    const rows = await sql<WaitRow>(
      `select id, guest_name, phone, pax, notes, created_at
       from waitlist
       where venue_id = $1 and service_date = $2::date
       order by created_at asc`,
      [identity.venueId, date.slice(0, 10)],
    );
    return privateJson({ entries: rows });
  } catch (error) {
    console.error("GET /api/waitlist", error);
    return privateJson({ error: "No se pudo cargar la lista de espera" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as {
      date?: string;
      guest_name?: string;
      phone?: string;
      pax?: number;
      notes?: string;
    };
    const name = body.guest_name?.trim() ?? "";
    if (!name) return privateJson({ error: "Escribe el nombre" }, { status: 400 });
    const pax = Math.min(20, Math.max(1, Number(body.pax) || 2));
    const date = (body.date || todayISODate()).slice(0, 10);
    const rows = await sql<WaitRow>(
      `insert into waitlist (venue_id, service_date, guest_name, phone, pax, notes)
       values ($1, $2, $3, $4, $5, $6)
       returning id, guest_name, phone, pax, notes, created_at`,
      [
        identity.venueId,
        date,
        name,
        body.phone?.trim() || null,
        pax,
        body.notes?.trim() || null,
      ],
    );
    return privateJson({ entry: rows[0] }, { status: 201 });
  } catch (error) {
    console.error("POST /api/waitlist", error);
    return privateJson({ error: "No se pudo apuntar en la lista de espera" }, { status: 500 });
  }
}
