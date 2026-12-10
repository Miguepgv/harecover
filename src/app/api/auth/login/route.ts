import {
  privateJson,
  requireViewer,
  signVenueSession,
  venueSessionCookie,
} from "@/lib/auth";
import { openVenue } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as {
      venue_id?: string;
      password?: string;
    };
    const venue = await openVenue(body.venue_id ?? "", body.password ?? "");
    const response = privateJson(venue);
    response.headers.set(
      "set-cookie",
      venueSessionCookie(signVenueSession(venue.id)),
    );
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo entrar";
    const status = /incorrecta/.test(message)
      ? 401
      : /no existe/.test(message)
        ? 404
        : /contraseña|Contraseña/.test(message)
          ? 400
          : 500;
    if (status === 500) console.error("POST /api/auth/login", error);
    return privateJson({ error: message }, { status });
  }
}
