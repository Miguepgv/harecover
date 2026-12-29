import { privateJson, requireBar } from "@/lib/auth";
import {
  createReservation,
  getFloorState,
  getReservationsForDate,
  getVenue,
  tablesBelongToVenue,
} from "@/lib/data";
import { appOrigin, sendBookingEmail, sendSameDayConfirmEmail } from "@/lib/online-data";
import { madridToday } from "@/lib/online";
import { suggestCombinations } from "@/lib/suggestions";
import { currentQuarterHour, isQuarterHour, todayISODate } from "@/lib/time";
import { TurnGapError } from "@/lib/turn-gap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;

    const { searchParams } = new URL(request.url);
    const date = searchParams.get("date") || todayISODate();
    const suggest = searchParams.get("suggest");
    const pax = Number(searchParams.get("pax") || "0");
    const time = searchParams.get("time") || "20:00";
    const preferred = searchParams.get("preferred_table_id");

    const reservations = await getReservationsForDate(date, identity.venueId);

    if (suggest === "1" && pax > 0) {
      const floor = await getFloorState(identity.venueId);
      const suggestions = suggestCombinations({
        pax,
        combinations: floor.combinations,
        reservations,
        date,
        time,
        preferredTableId: preferred,
      });
      return privateJson({ reservations, suggestions });
    }

    return privateJson({ reservations });
  } catch (error) {
    console.error("GET /api/reservations", error);
    return privateJson(
      {
        error: "reservations_load_failed",
        message:
          error instanceof Error
            ? error.message
            : "Error al cargar reservas",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;

    const body = await request.json();
    const walkIn = body.walk_in === true;
    if (walkIn) {
      body.guest_name = "";
      body.booked_by = "Walk-in";
      body.reservation_date = body.reservation_date || todayISODate();
      body.reservation_time = body.reservation_time || currentQuarterHour();
    }
    if (!walkIn && (!body.guest_name || !body.reservation_date || !body.reservation_time)) {
      return privateJson({ error: "Faltan datos" }, { status: 400 });
    }
    if (!walkIn && !String(body.booked_by ?? "").trim()) {
      return privateJson(
        { error: "Falta quién apunta la reserva" },
        { status: 400 },
      );
    }
    if (!body.pax || Number(body.pax) < 1) {
      return privateJson({ error: "Pax inválido" }, { status: 400 });
    }
    if (walkIn && (!Array.isArray(body.table_ids) || body.table_ids.length === 0)) {
      return privateJson({ error: "Falta la mesa del walk-in" }, { status: 400 });
    }
    if (!isQuarterHour(String(body.reservation_time))) {
      return privateJson(
        { error: "La hora tiene que ser en punto, y cuarto, y media o menos cuarto" },
        { status: 400 },
      );
    }

    const tableIds = Array.isArray(body.table_ids)
      ? body.table_ids.filter((id: unknown) => typeof id === "string")
      : [];
    if (
      tableIds.length > 0 &&
      !(await tablesBelongToVenue(tableIds, identity.venueId))
    ) {
      return privateJson(
        { error: "Esas mesas no son de este bar" },
        { status: 400 },
      );
    }
    if (
      typeof body.preferred_table_id === "string" &&
      body.preferred_table_id &&
      !(await tablesBelongToVenue([body.preferred_table_id], identity.venueId))
    ) {
      return privateJson({ error: "Esa mesa no es de este bar" }, { status: 400 });
    }

    const reservation = await createReservation({
      reservation_date: body.reservation_date,
      reservation_time: body.reservation_time,
      guest_name: body.guest_name,
      phone: body.phone,
      email: body.email,
      pax: Number(body.pax),
      notes: body.notes,
      booked_by: body.booked_by,
      preferred_table_id: body.preferred_table_id,
      table_ids: body.table_ids,
      auto_assign: body.auto_assign === true,
      venue_id: identity.venueId,
      status: walkIn ? "arrived" : undefined,
    });
    if (walkIn) {
      return privateJson(reservation, { status: 201 });
    }
    const venue = await getVenue(identity.venueId);
    const mail = await sendBookingEmail({
      venueId: identity.venueId,
      venueName: venue?.name ?? "el local",
      to: reservation.email,
      guestName: reservation.guest_name,
      date: reservation.reservation_date,
      time: reservation.reservation_time,
      pax: reservation.pax,
    });
    const confirmMail =
      reservation.reservation_date === madridToday()
        ? await sendSameDayConfirmEmail(reservation.id, appOrigin(request))
        : { sent: false, skipped: true };

    return privateJson({ ...reservation, mail, confirmMail }, { status: 201 });
  } catch (error) {
    if (error instanceof TurnGapError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    console.error("POST /api/reservations", error);
    return privateJson(
      {
        error: "reservation_create_failed",
        message:
          error instanceof Error ? error.message : "Error al crear reserva",
      },
      { status: 500 },
    );
  }
}
