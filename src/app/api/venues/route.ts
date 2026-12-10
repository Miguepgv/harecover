import {
  privateJson,
  requireViewer,
  signVenueSession,
  venueSessionCookie,
} from "@/lib/auth";
import { createVenue, listVenueGates } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const venues = await listVenueGates();
    return privateJson({ venues });
  } catch (error) {
    console.error("GET /api/venues", error);
    const message = error instanceof Error ? error.message : "No se pudieron cargar los bares";
    return privateJson({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { name?: string; password?: string };
    const venue = await createVenue(body.name ?? "", body.password ?? "");
    const response = privateJson(venue);
    response.headers.set(
      "set-cookie",
      venueSessionCookie(signVenueSession(venue.id)),
    );
    return response;
  } catch (error) {
    console.error("POST /api/venues", error);
    const message = error instanceof Error ? error.message : "No se pudo crear el bar";
    const status = /Escribe|nombre|Ya hay|contraseña|Contraseña/.test(message)
      ? 400
      : 500;
    return privateJson({ error: message }, { status });
  }
}
