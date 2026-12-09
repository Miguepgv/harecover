import { sql } from "@/lib/db";
import { pickBestCombination, suggestCombinations } from "@/lib/suggestions";
import {
  DEFAULT_TABLE_PRESETS,
  normalizeTableRow,
  withPresetDimensions,
} from "@/lib/table-presets";
import type {
  CreateReservationInput,
  DiningTable,
  FloorState,
  Reservation,
  ReservationStatus,
  Room,
  TableCombination,
  TableHeightPreset,
  TableShape,
  TableSizePreset,
  Venue,
} from "@/lib/types";
import { DEFAULT_VENUE_ID } from "@/lib/types";
import { normalizeTime } from "@/lib/time";

type VenueRow = {
  id: string;
  name: string;
  slug: string;
};

type RoomRow = {
  id: string;
  name: string;
  width: number;
  height: number;
  sort_order: number;
  venue_id: string;
};

type TableRow = {
  id: string;
  room_id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  seats: number;
  min_seats?: number;
  shape: string;
  size_preset?: string;
  height_preset?: string;
};

type CombinationRow = {
  id: string;
  name: string;
  min_pax: number;
  max_pax: number;
  priority: number;
  venue_id: string;
};

type MemberRow = {
  combination_id: string;
  table_id: string;
};

type ReservationRow = {
  id: string;
  reservation_date: string;
  reservation_time: string;
  guest_name: string;
  phone: string | null;
  pax: number;
  notes: string | null;
  preferred_table_id: string | null;
  status: ReservationStatus;
  venue_id: string;
  created_at: string;
};

export async function listVenues(): Promise<Venue[]> {
  const rows = await sql<VenueRow>(
    "select id, name, slug from venues order by name asc",
  );
  if (rows.length > 0) return rows;
  const created = await sql<VenueRow>(
    `insert into venues (id, name, slug)
     values ($1, 'Harecover', 'harecover')
     on conflict (slug) do update set name = excluded.name
     returning id, name, slug`,
    [DEFAULT_VENUE_ID],
  );
  return created;
}

export async function resolveVenueId(venueId?: string | null): Promise<string> {
  const venues = await listVenues();
  if (venueId && venues.some((v) => v.id === venueId)) return venueId;
  return venues[0]?.id ?? DEFAULT_VENUE_ID;
}

function mapDate(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function mapTime(value: string): string {
  return normalizeTime(String(value).slice(0, 5));
}

export async function getFloorState(venueId?: string | null): Promise<FloorState> {
  const venues = await listVenues();
  const activeVenueId = await resolveVenueId(venueId);
  const venue =
    venues.find((v) => v.id === activeVenueId) ??
    venues[0] ?? {
      id: DEFAULT_VENUE_ID,
      name: "Harecover",
      slug: "harecover",
    };

  const [rooms, combinations, members] = await Promise.all([
    sql<RoomRow>(
      `select * from rooms
       where venue_id = $1
       order by sort_order asc, name asc`,
      [activeVenueId],
    ),
    sql<CombinationRow>(
      `select * from table_combinations
       where venue_id = $1
       order by priority asc, name asc`,
      [activeVenueId],
    ),
    sql<MemberRow>("select * from table_combination_members"),
  ]);

  const roomIds = rooms.map((r) => r.id);
  let tables: TableRow[] = [];
  if (roomIds.length > 0) {
    const placeholders = roomIds.map((_, i) => `$${i + 1}`).join(", ");
    tables = await sql<TableRow>(
      `select * from dining_tables
       where room_id in (${placeholders})
       order by label asc`,
      roomIds,
    );
  }

  const membersByCombination = new Map<string, string[]>();
  for (const member of members) {
    const list = membersByCombination.get(member.combination_id) ?? [];
    list.push(member.table_id);
    membersByCombination.set(member.combination_id, list);
  }

  return {
    venue,
    venues,
    rooms: rooms as Room[],
    tables: tables.map((row) => normalizeTableRow(row)),
    combinations: combinations.map((c) => ({
      ...c,
      table_ids: membersByCombination.get(c.id) ?? [],
    })),
  };
}

export async function getReservationsForDate(
  date: string,
  venueId?: string | null,
): Promise<Reservation[]> {
  const activeVenueId = await resolveVenueId(venueId);
  const rows = await sql<ReservationRow>(
    `select * from reservations
     where reservation_date = $1 and venue_id = $2
     order by reservation_time asc, guest_name asc`,
    [date, activeVenueId],
  );

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  const assignments = await sql<{
    reservation_id: string;
    table_id: string;
    label: string;
  }>(
    `select rt.reservation_id, rt.table_id, t.label
     from reservation_tables rt
     join dining_tables t on t.id = rt.table_id
     where rt.reservation_id in (${placeholders})
     order by t.label asc`,
    ids,
  );

  const byReservation = new Map<string, { ids: string[]; labels: string[] }>();
  for (const row of assignments) {
    const entry = byReservation.get(row.reservation_id) ?? {
      ids: [],
      labels: [],
    };
    entry.ids.push(row.table_id);
    entry.labels.push(row.label);
    byReservation.set(row.reservation_id, entry);
  }

  return rows.map((row) => {
    const assigned = byReservation.get(row.id) ?? { ids: [], labels: [] };
    return {
      id: row.id,
      reservation_date: mapDate(row.reservation_date),
      reservation_time: mapTime(row.reservation_time),
      guest_name: row.guest_name,
      phone: row.phone,
      pax: row.pax,
      notes: row.notes,
      preferred_table_id: row.preferred_table_id,
      status: row.status,
      table_ids: assigned.ids,
      table_labels: assigned.labels,
      venue_id: row.venue_id,
      created_at: row.created_at,
    };
  });
}

async function setReservationTables(
  reservationId: string,
  tableIds: string[],
) {
  await sql("delete from reservation_tables where reservation_id = $1", [
    reservationId,
  ]);
  for (const tableId of tableIds) {
    await sql(
      "insert into reservation_tables (reservation_id, table_id) values ($1, $2)",
      [reservationId, tableId],
    );
  }
}

export async function createReservation(
  input: CreateReservationInput,
): Promise<Reservation> {
  const venueId = await resolveVenueId(input.venue_id);
  const floor = await getFloorState(venueId);
  const existing = await getReservationsForDate(
    input.reservation_date,
    venueId,
  );
  let tableIds = input.table_ids ?? [];

  const suggestions = suggestCombinations({
    pax: input.pax,
    combinations: floor.combinations,
    reservations: existing,
    date: input.reservation_date,
    time: normalizeTime(input.reservation_time),
    preferredTableId: input.preferred_table_id,
  });

  const selectedFits = suggestions.some(
    (s) =>
      s.available &&
      s.combination.table_ids.length === tableIds.length &&
      s.combination.table_ids.every((id) => tableIds.includes(id)),
  );

  // Auto-assign only when explicitly requested (suggestions feature paused in UI)
  if (input.auto_assign === true && !selectedFits) {
    const best = pickBestCombination(suggestions);
    tableIds = best ? best.table_ids : [];
  }

  const rows = await sql<{ id: string }>(
    `insert into reservations
      (reservation_date, reservation_time, guest_name, phone, pax, notes, preferred_table_id, status, venue_id)
     values ($1, $2, $3, $4, $5, $6, $7, 'confirmed', $8)
     returning id`,
    [
      input.reservation_date,
      normalizeTime(input.reservation_time),
      input.guest_name.trim(),
      input.phone?.trim() || null,
      input.pax,
      input.notes?.trim() || null,
      input.preferred_table_id || null,
      venueId,
    ],
  );

  const id = rows[0].id;
  if (tableIds.length > 0) {
    await setReservationTables(id, tableIds);
  }

  const created = await getReservationsForDate(
    input.reservation_date,
    venueId,
  );
  return created.find((r) => r.id === id)!;
}

export async function updateReservation(
  id: string,
  patch: Partial<CreateReservationInput> & { status?: ReservationStatus },
): Promise<Reservation | null> {
  const currentRows = await sql<ReservationRow>(
    "select * from reservations where id = $1",
    [id],
  );
  if (currentRows.length === 0) return null;
  const current = currentRows[0];

  const nextDate = patch.reservation_date ?? mapDate(current.reservation_date);
  const nextTime = normalizeTime(
    patch.reservation_time ?? mapTime(current.reservation_time),
  );
  const nextName = patch.guest_name?.trim() ?? current.guest_name;
  const nextPhone =
    patch.phone !== undefined
      ? patch.phone?.trim() || null
      : current.phone;
  const nextPax = patch.pax ?? current.pax;
  const nextNotes =
    patch.notes !== undefined ? patch.notes?.trim() || null : current.notes;
  const nextPreferred =
    patch.preferred_table_id !== undefined
      ? patch.preferred_table_id || null
      : current.preferred_table_id;
  const nextStatus = patch.status ?? current.status;

  await sql(
    `update reservations set
      reservation_date = $2,
      reservation_time = $3,
      guest_name = $4,
      phone = $5,
      pax = $6,
      notes = $7,
      preferred_table_id = $8,
      status = $9
     where id = $1`,
    [
      id,
      nextDate,
      nextTime,
      nextName,
      nextPhone,
      nextPax,
      nextNotes,
      nextPreferred,
      nextStatus,
    ],
  );

  if (patch.table_ids) {
    await setReservationTables(id, patch.table_ids);
  } else if (patch.auto_assign || patch.pax || patch.reservation_time) {
    const floor = await getFloorState(current.venue_id);
    const existing = await getReservationsForDate(nextDate, current.venue_id);
    const suggestions = suggestCombinations({
      pax: nextPax,
      combinations: floor.combinations,
      reservations: existing,
      date: nextDate,
      time: nextTime,
      ignoreReservationId: id,
      preferredTableId: nextPreferred,
    });
    const best = pickBestCombination(suggestions);
    if (best && patch.auto_assign) {
      await setReservationTables(id, best.table_ids);
    }
  }

  const list = await getReservationsForDate(nextDate, current.venue_id);
  return list.find((r) => r.id === id) ?? null;
}

export async function deleteReservation(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from reservations where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}

export async function createRoom(
  name: string,
  venueId?: string | null,
): Promise<Room> {
  const activeVenueId = await resolveVenueId(venueId);
  const orderRows = await sql<{ max: number | null }>(
    "select max(sort_order) as max from rooms where venue_id = $1",
    [activeVenueId],
  );
  const sortOrder = (orderRows[0]?.max ?? -1) + 1;
  const rows = await sql<RoomRow>(
    `insert into rooms (name, sort_order, venue_id) values ($1, $2, $3)
     returning *`,
    [name.trim() || "Nuevo salón", sortOrder, activeVenueId],
  );
  return rows[0];
}

export async function updateRoom(
  id: string,
  patch: Partial<Pick<Room, "name" | "width" | "height">>,
): Promise<Room | null> {
  const current = await sql<RoomRow>("select * from rooms where id = $1", [id]);
  if (current.length === 0) return null;
  const row = current[0];
  const rows = await sql<RoomRow>(
    `update rooms set
      name = $2,
      width = $3,
      height = $4
     where id = $1
     returning *`,
    [
      id,
      patch.name?.trim() || row.name,
      patch.width ?? row.width,
      patch.height ?? row.height,
    ],
  );
  return rows[0] ?? null;
}

export async function deleteRoom(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from rooms where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}

export async function createTable(input: {
  room_id: string;
  label?: string;
  x?: number;
  y?: number;
  seats?: number;
  min_seats?: number;
  shape?: TableShape;
  size_preset?: TableSizePreset;
  height_preset?: TableHeightPreset;
}): Promise<DiningTable> {
  const existing = await sql<{ label: string }>(
    "select label from dining_tables where room_id = $1",
    [input.room_id],
  );
  const used = new Set(existing.map((t) => t.label));
  let label = input.label?.trim();
  if (!label) {
    let n = existing.length + 1;
    while (used.has(String(n))) n += 1;
    label = String(n);
  }

  const presets = withPresetDimensions({
    size_preset: input.size_preset ?? DEFAULT_TABLE_PRESETS.size_preset,
    height_preset: input.height_preset ?? DEFAULT_TABLE_PRESETS.height_preset,
    shape: input.shape ?? DEFAULT_TABLE_PRESETS.shape,
    min_seats: input.min_seats ?? DEFAULT_TABLE_PRESETS.min_seats,
    seats: input.seats ?? DEFAULT_TABLE_PRESETS.seats,
  });

  const rows = await sql<TableRow>(
    `insert into dining_tables (
       room_id, label, x, y, width, height, seats, min_seats,
       shape, size_preset, height_preset
     )
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning *`,
    [
      input.room_id,
      label,
      input.x ?? 48,
      input.y ?? 48,
      presets.width,
      presets.height,
      presets.seats,
      presets.min_seats,
      presets.shape,
      presets.size_preset,
      presets.height_preset,
    ],
  );

  const table = normalizeTableRow(rows[0]);
  const roomRows = await sql<{ venue_id: string }>(
    "select venue_id from rooms where id = $1",
    [table.room_id],
  );
  const venueId = await resolveVenueId(roomRows[0]?.venue_id);
  const combo = await sql<{ id: string }>(
    `insert into table_combinations (name, min_pax, max_pax, priority, venue_id)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [`Mesa ${table.label}`, table.min_seats, table.seats, 100, venueId],
  );
  if (combo[0]) {
    await sql(
      `insert into table_combination_members (combination_id, table_id)
       values ($1, $2)`,
      [combo[0].id, table.id],
    );
  }

  return table;
}

export async function updateTable(
  id: string,
  patch: Partial<
    Pick<
      DiningTable,
      | "label"
      | "x"
      | "y"
      | "width"
      | "height"
      | "seats"
      | "min_seats"
      | "shape"
      | "size_preset"
      | "height_preset"
      | "room_id"
    >
  >,
): Promise<DiningTable | null> {
  const current = await sql<TableRow>(
    "select * from dining_tables where id = $1",
    [id],
  );
  if (current.length === 0) return null;
  const row = normalizeTableRow(current[0]);
  const next = withPresetDimensions({
    size_preset: patch.size_preset ?? row.size_preset,
    height_preset: patch.height_preset ?? row.height_preset,
    shape: patch.shape ?? row.shape,
    min_seats: patch.min_seats ?? row.min_seats,
    seats: patch.seats ?? row.seats,
  });
  const rows = await sql<TableRow>(
    `update dining_tables set
      room_id = $2,
      label = $3,
      x = $4,
      y = $5,
      width = $6,
      height = $7,
      seats = $8,
      min_seats = $9,
      shape = $10,
      size_preset = $11,
      height_preset = $12
     where id = $1
     returning *`,
    [
      id,
      patch.room_id ?? row.room_id,
      patch.label?.trim() || row.label,
      patch.x ?? row.x,
      patch.y ?? row.y,
      next.width,
      next.height,
      next.seats,
      next.min_seats,
      next.shape,
      next.size_preset,
      next.height_preset,
    ],
  );
  return rows[0] ? normalizeTableRow(rows[0]) : null;
}

export async function deleteTable(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from dining_tables where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}

export async function createCombination(input: {
  name: string;
  min_pax: number;
  max_pax: number;
  table_ids: string[];
  priority?: number;
  venue_id?: string | null;
}): Promise<TableCombination> {
  const venueId = await resolveVenueId(input.venue_id);
  const rows = await sql<CombinationRow>(
    `insert into table_combinations (name, min_pax, max_pax, priority, venue_id)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [
      input.name.trim(),
      input.min_pax,
      input.max_pax,
      input.priority ?? 50,
      venueId,
    ],
  );
  const combo = rows[0];
  for (const tableId of input.table_ids) {
    await sql(
      `insert into table_combination_members (combination_id, table_id)
       values ($1, $2)`,
      [combo.id, tableId],
    );
  }
  return { ...combo, table_ids: input.table_ids };
}

export async function deleteCombination(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from table_combinations where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}

export async function joinTablesAsCombination(
  tableIds: string[],
  venueId?: string | null,
): Promise<TableCombination | null> {
  if (tableIds.length < 2) return null;
  const placeholders = tableIds.map((_, i) => `$${i + 1}`).join(", ");
  const tables = await sql<TableRow>(
    `select * from dining_tables where id in (${placeholders})`,
    tableIds,
  );
  if (tables.length < 2) return null;

  const labels = tables
    .map((t) => t.label)
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const totalSeats = tables.reduce((sum, t) => sum + t.seats, 0);
  const minSingle = Math.min(...tables.map((t) => t.seats));
  const minPax = Math.max(minSingle + 1, Math.ceil(totalSeats * 0.6));
  const maxPax = totalSeats;

  let resolvedVenueId = venueId ?? null;
  if (!resolvedVenueId) {
    const room = await sql<{ venue_id: string }>(
      "select venue_id from rooms where id = $1",
      [tables[0].room_id],
    );
    resolvedVenueId = room[0]?.venue_id ?? null;
  }

  return createCombination({
    name: labels.join("+"),
    min_pax: minPax,
    max_pax: maxPax,
    table_ids: tables.map((t) => t.id),
    priority: 20,
    venue_id: resolvedVenueId,
  });
}
