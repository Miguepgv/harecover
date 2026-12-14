import { privateJson } from "@/lib/auth";
import { openSlotsForDate, venueBySlug } from "@/lib/online-data";
import { todayISODate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params;
    const venue = await venueBySlug(slug);
    if (!venue) return privateJson({ error: "Ese bar no existe" }, { status: 404 });
    const url = new URL(request.url);
    const date = url.searchParams.get("date") || todayISODate();
    const pax = Math.min(20, Math.max(1, Number(url.searchParams.get("pax") || "2")));
    const availability = await openSlotsForDate(venue.id, date.slice(0, 10), pax);
    return privateJson({
      venue: venue.name,
      date: date.slice(0, 10),
      pax,
      slots: availability.slots,
      notices: availability.notices,
    });
  } catch (error) {
    console.error("GET /api/public/availability", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo consultar" },
      { status: 500 },
    );
  }
}
