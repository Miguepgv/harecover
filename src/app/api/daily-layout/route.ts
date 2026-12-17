import { privateJson, requireBar } from "@/lib/auth";
import {
  joinTablesForDate,
  placeJoinedTablesForDate,
  placeTableForDate,
  splitTablesForDate,
  tablesBelongToVenue,
} from "@/lib/data";
import type { ServiceShift } from "@/lib/time";

function readShift(value: unknown): ServiceShift {
  if (value === "day" || value === "night") return value;
  throw new Error("Elige día o noche");
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await requireBar(request);
    if (identity instanceof Response) return identity;
    const body = await request.json();
    const tableIds = Array.isArray(body.table_ids)
      ? body.table_ids.filter((id: unknown) => typeof id === "string")
      : [];
    const date = typeof body.date === "string" ? body.date : "";
    const shift = readShift(body.shift);

    if (body.action === "join") {
      if (!(await tablesBelongToVenue(tableIds, identity.venueId))) {
        return privateJson({ error: "Esas mesas no son de este bar" }, { status: 404 });
      }
      await joinTablesForDate({
        date,
        shift,
        tableIds,
        venueId: identity.venueId,
      });
      return privateJson({ ok: true });
    }

    if (body.action === "split") {
      if (!(await tablesBelongToVenue(tableIds, identity.venueId))) {
        return privateJson({ error: "Esas mesas no son de este bar" }, { status: 404 });
      }
      await splitTablesForDate(date, shift, tableIds);
      return privateJson({ ok: true });
    }

    if (body.action === "move") {
      const tableId = typeof body.table_id === "string" ? body.table_id : "";
      const x = Number(body.x);
      const y = Number(body.y);
      const orientation =
        body.orientation === "vertical" || body.orientation === "horizontal"
          ? body.orientation
          : null;
      if (!(await tablesBelongToVenue([tableId], identity.venueId))) {
        return privateJson({ error: "Esa mesa no es de este bar" }, { status: 404 });
      }
      await placeTableForDate({ date, shift, tableId, x, y, orientation });
      return privateJson({ ok: true });
    }

    if (body.action === "place") {
      const groupId = typeof body.group_id === "string" ? body.group_id : "";
      const tables = Array.isArray(body.tables)
        ? body.tables.flatMap(
            (table: {
              id?: unknown;
              x?: unknown;
              y?: unknown;
              orientation?: unknown;
            }) => {
              if (!table || typeof table.id !== "string") return [];
              const x = Number(table.x);
              const y = Number(table.y);
              const orientation =
                table.orientation === "vertical" ||
                table.orientation === "horizontal"
                  ? table.orientation
                  : null;
              return [{ id: table.id, x, y, orientation }];
            },
          )
        : [];
      if (
        !(await tablesBelongToVenue(
          tables.map((table: { id: string }) => table.id),
          identity.venueId,
        ))
      ) {
        return privateJson({ error: "Esas mesas no son de este bar" }, { status: 404 });
      }
      await placeJoinedTablesForDate({ date, shift, groupId, tables });
      return privateJson({ ok: true });
    }

    return privateJson({ error: "Acción no válida" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/daily-layout", error);
    const message =
      error instanceof Error ? error.message : "No se pudo guardar el plano del día";
    const status = /Selecciona|mismo salón|Fecha|Salón|grupo|posición|junta|Elige/.test(message)
      ? 400
      : 500;
    return privateJson({ error: message }, { status });
  }
}
