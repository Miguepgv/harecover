import { privateJson, requireBar } from "@/lib/auth";
import {
  applyShiftRules,
  getMailRow,
  getOnlineCutoffs,
  loadCalendar,
  loadShiftRules,
  publicMail,
  saveMail,
} from "@/lib/online-data";
import { madridToday } from "@/lib/online";
import type { OnlineScope, OnlineShiftRule } from "@/lib/online";
import { getVenue } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCOPES = new Set<OnlineScope>(["week", "month", "year", "forever"]);

export async function GET(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const venue = await getVenue(identity.venueId);
    const requested = new URL(request.url).searchParams.get("month");
    const month = /^\d{4}-\d{2}$/.test(requested ?? "")
      ? requested!
      : madridToday().slice(0, 7);
    const [shifts, mail, days, cutoff] = await Promise.all([
      loadShiftRules(identity.venueId),
      getMailRow(identity.venueId),
      loadCalendar(identity.venueId, month),
      getOnlineCutoffs(identity.venueId),
    ]);
    return privateJson({
      slug: venue?.slug ?? "",
      shifts,
      mail: publicMail(mail),
      month,
      days,
      cutoff,
    });
  } catch (error) {
    console.error("GET /api/online", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo cargar" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as { mail?: Parameters<typeof saveMail>[1] };
    if (!body.mail) {
      return privateJson({ error: "Faltan los datos del correo" }, { status: 400 });
    }
    const mail = await saveMail(identity.venueId, body.mail);
    return privateJson({ mail });
  } catch (error) {
    console.error("PUT /api/online", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo guardar" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = (await request.json()) as {
      scope?: OnlineScope;
      shifts?: OnlineShiftRule[];
    };
    if (!body.scope || !SCOPES.has(body.scope) || !Array.isArray(body.shifts)) {
      return privateJson({ error: "Elige dónde copiar el horario" }, { status: 400 });
    }
    await applyShiftRules(identity.venueId, body.shifts, body.scope);
    return privateJson({ ok: true });
  } catch (error) {
    console.error("POST /api/online", error);
    return privateJson(
      { error: error instanceof Error ? error.message : "No se pudo copiar" },
      { status: 500 },
    );
  }
}
