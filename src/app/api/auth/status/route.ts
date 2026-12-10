import { privateJson, readVenueSession, requireViewer } from "@/lib/auth";
import { getVenue } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const venueId = readVenueSession(request);
  if (!venueId) return privateJson({ authenticated: false, venue: null });
  const venue = await getVenue(venueId);
  if (!venue) return privateJson({ authenticated: false, venue: null });
  return privateJson({ authenticated: true, venue });
}
