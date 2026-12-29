import { sql } from "@/lib/db";
import { cleanPassword, hashPassword, verifyPassword } from "@/lib/password";
import { phoneKey } from "@/lib/phone";
import { pickBestCombination, suggestCombinations } from "@/lib/suggestions";
import {
  calendarDate,
  DEFAULT_TABLE_PRESETS,
  normalizeTableRow,
  withPresetDimensions,
} from "@/lib/table-presets";
import type {
  CreateReservationInput,
  CustomerLookup,
  DiningTable,
  FloorFixture,
  FloorFixtureKind,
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
import { normalizeTime, timesConflict, type ServiceShift } from "@/lib/time";
import { TurnGapError, turnGapMessage } from "@/lib/turn-gap";

type VenueRow = {
  id: string;
  name: string;
  slug: string;
  password_hash?: string | null;
};

export type VenueGate = Venue & { has_password: boolean };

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
  orientation?: string;
  service_date?: string | Date | null;
  service_shift?: string | null;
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
  email: string | null;
  booked_by: string | null;
  source: string | null;
  guest_confirmed_at: string | Date | null;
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
     values ($1, 'La Liebre', 'harecover')
     on conflict (slug) do update set name = excluded.name
     returning id, name, slug`,
    [DEFAULT_VENUE_ID],
  );
  return created;
}

export async function listVenueGates(): Promise<VenueGate[]> {
  await listVenues();
  const rows = await sql<VenueRow & { password_hash: string | null }>(
    "select id, name, slug, password_hash from venues order by name asc",
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    has_password: Boolean(row.password_hash),
  }));
}

export async function getVenue(id: string): Promise<Venue | null> {
  const rows = await sql<VenueRow>(
    "select id, name, slug from venues where id = $1",
    [id],
  );
  return rows[0] ?? null;
}

export async function openVenue(
  venueId: string,
  password: string,
): Promise<Venue> {
  const secret = cleanPassword(password);
  const rows = await sql<VenueRow & { password_hash: string | null }>(
    "select id, name, slug, password_hash from venues where id = $1",
    [venueId],
  );
  const row = rows[0];
  if (!row) throw new Error("Ese bar no existe");
  if (!row.password_hash) {
    const hash = await hashPassword(secret);
    const updated = await sql<VenueRow>(
      `update venues set password_hash = $2
       where id = $1 and password_hash is null
       returning id, name, slug`,
      [row.id, hash],
    );
    if (updated[0]) return updated[0];
    const again = await sql<VenueRow & { password_hash: string | null }>(
      "select id, name, slug, password_hash from venues where id = $1",
      [row.id],
    );
    const current = again[0];
    if (
      !current?.password_hash ||
      !(await verifyPassword(secret, current.password_hash))
    ) {
      throw new Error("Contraseña incorrecta");
    }
    return { id: current.id, name: current.name, slug: current.slug };
  }
  if (!(await verifyPassword(secret, row.password_hash))) {
    throw new Error("Contraseña incorrecta");
  }
  return { id: row.id, name: row.name, slug: row.slug };
}

export async function belongsToVenue(
  kind: "reservation" | "room" | "combination" | "table" | "fixture",
  id: string,
  venueId: string,
): Promise<boolean> {
  if (kind === "reservation") {
    const rows = await sql(
      "select 1 from reservations where id = $1 and venue_id = $2",
      [id, venueId],
    );
    return rows.length > 0;
  }
  if (kind === "room") {
    const rows = await sql(
      "select 1 from rooms where id = $1 and venue_id = $2",
      [id, venueId],
    );
    return rows.length > 0;
  }
  if (kind === "combination") {
    const rows = await sql(
      "select 1 from table_combinations where id = $1 and venue_id = $2",
      [id, venueId],
    );
    return rows.length > 0;
  }
  if (kind === "table") {
    const rows = await sql(
      `select 1 from dining_tables t
       join rooms r on r.id = t.room_id
       where t.id = $1 and r.venue_id = $2`,
      [id, venueId],
    );
    return rows.length > 0;
  }
  const rows = await sql(
    `select 1 from floor_fixtures f
     join rooms r on r.id = f.room_id
     where f.id = $1 and r.venue_id = $2`,
    [id, venueId],
  );
  return rows.length > 0;
}

export async function tablesBelongToVenue(
  ids: string[],
  venueId: string,
): Promise<boolean> {
  const unique = [...new Set(ids.filter((id) => typeof id === "string" && id))];
  if (unique.length === 0) return true;
  const rows = await sql<{ id: string }>(
    `select t.id::text as id
     from dining_tables t
     join rooms r on r.id = t.room_id
     where r.venue_id = $1 and t.id = any($2::uuid[])`,
    [venueId, unique],
  );
  return rows.length === unique.length;
}

export async function resolveVenueId(venueId?: string | null): Promise<string> {
  const venues = await listVenues();
  if (venueId && venues.some((v) => v.id === venueId)) return venueId;
  return venues[0]?.id ?? DEFAULT_VENUE_ID;
}

function venueSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return base || "bar";
}

export async function createVenue(
  name: string,
  password: string,
): Promise<Venue> {
  const clean = name.trim();
  if (!clean) throw new Error("Escribe el nombre del bar");
  if (clean.length > 80) throw new Error("El nombre del bar es demasiado largo");
  const secret = cleanPassword(password);
  const venues = await listVenues();
  if (venues.some((venue) => venue.name.toLowerCase() === clean.toLowerCase())) {
    throw new Error("Ya hay un bar con ese nombre");
  }
  let slug = venueSlug(clean);
  let suffix = 2;
  while (venues.some((venue) => venue.slug === slug)) {
    slug = `${venueSlug(clean).slice(0, 36)}-${suffix}`;
    suffix += 1;
  }
  const hash = await hashPassword(secret);
  const rows = await sql<VenueRow>(
    `insert into venues (name, slug, password_hash)
     values ($1, $2, $3)
     returning id, name, slug`,
    [clean, slug, hash],
  );
  return rows[0];
}

function mapDate(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  const yyyy = value.getFullYear();
  const mm = String(value.getMonth() + 1).padStart(2, "0");
  const dd = String(value.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function mapTime(value: string): string {
  return normalizeTime(String(value).slice(0, 5));
}

type DailyLayoutRow = {
  table_id: string;
  x: number;
  y: number;
  group_id: string;
  orientation?: string | null;
};

function arrangeJoined(
  tables: Array<{ id: string; x: number; y: number; width: number; height: number }>,
  room: { width: number; height: number },
): Array<{ id: string; x: number; y: number }> {
  const gap = 6;
  const margin = 12;
  const sorted = [...tables].sort((a, b) => a.x - b.x || a.y - b.y);
  const maxRow = Math.max(80, room.width - margin * 2);
  const rows: typeof sorted[] = [];
  let row: typeof sorted = [];
  let rowWidth = 0;

  for (const table of sorted) {
    const next =
      row.length === 0 ? table.width : rowWidth + gap + table.width;
    if (row.length > 0 && next > maxRow) {
      rows.push(row);
      row = [table];
      rowWidth = table.width;
    } else {
      row.push(table);
      rowWidth = next;
    }
  }
  if (row.length > 0) rows.push(row);

  const rowHeights = rows.map((entry) =>
    Math.max(...entry.map((table) => table.height)),
  );
  const blockHeight =
    rowHeights.reduce((sum, height) => sum + height, 0) +
    gap * Math.max(0, rows.length - 1);
  const blockWidth = Math.max(
    ...rows.map(
      (entry) =>
        entry.reduce((sum, table) => sum + table.width, 0) +
        gap * Math.max(0, entry.length - 1),
    ),
  );
  const centerX =
    sorted.reduce((sum, table) => sum + table.x + table.width / 2, 0) /
    sorted.length;
  const centerY =
    sorted.reduce((sum, table) => sum + table.y + table.height / 2, 0) /
    sorted.length;
  const left = Math.max(
    margin,
    Math.min(centerX - blockWidth / 2, room.width - blockWidth - margin),
  );
  const top = Math.max(
    margin,
    Math.min(centerY - blockHeight / 2, room.height - blockHeight - margin),
  );

  const positions: Array<{ id: string; x: number; y: number }> = [];
  let y = top;
  for (let index = 0; index < rows.length; index += 1) {
    const entry = rows[index];
    const height = rowHeights[index];
    let x = left;
    for (const table of entry) {
      positions.push({
        id: table.id,
        x: Math.round(x),
        y: Math.round(y + (height - table.height) / 2),
      });
      x += table.width + gap;
    }
    y += height + gap;
  }
  return positions;
}

function asShift(value: unknown): ServiceShift | null {
  return value === "day" || value === "night" ? value : null;
}

export async function getFloorState(
  venueId?: string | null,
  date?: string | null,
  shift?: ServiceShift | null,
): Promise<FloorState> {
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

  const layoutDate = date?.slice(0, 10) ?? "";
  const validLayoutDate = /^\d{4}-\d{2}-\d{2}$/.test(layoutDate);
  const layoutShift = asShift(shift);
  tables = tables.filter((row) => {
    const only = calendarDate(row.service_date);
    if (!only) return true;
    if (!validLayoutDate || only !== layoutDate) return false;
    if (!layoutShift) return true;
    const tableShift = row.service_shift === "night" ? "night" : "day";
    return tableShift === layoutShift;
  });

  const dailyByTable = new Map<string, DailyLayoutRow>();
  if (validLayoutDate && layoutShift && tables.length > 0) {
    const placeholders = tables.map((_, index) => `$${index + 3}`).join(", ");
    const layouts = await sql<DailyLayoutRow>(
      `select table_id, x, y, group_id::text as group_id, orientation
       from daily_table_layouts
       where layout_date = $1 and shift = $2 and table_id in (${placeholders})`,
      [layoutDate, layoutShift, ...tables.map((table) => table.id)],
    );
    for (const layout of layouts) dailyByTable.set(layout.table_id, layout);
  }

  let fixtures: FloorFixture[] = [];
  if (roomIds.length > 0) {
    const placeholders = roomIds.map((_, index) => `$${index + 1}`).join(", ");
    const fixtureRows = await sql<FixtureRow>(
      `select * from floor_fixtures
       where room_id in (${placeholders})
       order by created_at asc`,
      roomIds,
    );
    fixtures = fixtureRows.map(normalizeFixtureRow);
  }

  let blockedTableIds: string[] = [];
  let foreverBlockedIds: string[] = [];
  if (activeVenueId) {
    const blockRows = await sql<{ table_id: string; block_date: string | Date | null }>(
      /^\d{4}-\d{2}-\d{2}$/.test(layoutDate)
        ? `select table_id, block_date
           from table_blocks
           where venue_id = $1
             and (block_date = $2::date or block_date is null)`
        : `select table_id, block_date
           from table_blocks
           where venue_id = $1 and block_date is null`,
      /^\d{4}-\d{2}-\d{2}$/.test(layoutDate)
        ? [activeVenueId, layoutDate]
        : [activeVenueId],
    );
    const opens = new Set<string>();
    if (/^\d{4}-\d{2}-\d{2}$/.test(layoutDate)) {
      const openRows = await sql<{ table_id: string }>(
        `select table_id from table_day_opens
         where venue_id = $1 and open_date = $2::date`,
        [activeVenueId, layoutDate],
      );
      for (const row of openRows) opens.add(row.table_id);
    }
    const blocked = new Set<string>();
    const forever = new Set<string>();
    for (const row of blockRows) {
      if (opens.has(row.table_id)) continue;
      blocked.add(row.table_id);
      if (!row.block_date) forever.add(row.table_id);
    }
    blockedTableIds = [...blocked];
    foreverBlockedIds = [...forever];
  }

  return {
    venue,
    venues,
    rooms: rooms as Room[],
    tables: tables.map((row) => {
      const table = normalizeTableRow(row);
      const daily = dailyByTable.get(table.id);
      return {
        ...table,
        daily_x: daily ? Number(daily.x) : null,
        daily_y: daily ? Number(daily.y) : null,
        daily_group_id: daily?.group_id ?? null,
        daily_orientation:
          daily?.orientation === "vertical" || daily?.orientation === "horizontal"
            ? daily.orientation
            : null,
      };
    }),
    combinations: combinations.map((c) => ({
      ...c,
      table_ids: membersByCombination.get(c.id) ?? [],
    })),
    fixtures,
    blocked_table_ids: blockedTableIds,
    forever_blocked_ids: foreverBlockedIds,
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
      email: row.email,
      booked_by: row.booked_by,
      source: row.source === "online" ? "online" : "staff",
      guest_confirmed: Boolean(row.guest_confirmed_at),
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

async function rememberCustomer(
  venueId: string,
  phone: string | null,
  name: string,
) {
  const key = phoneKey(phone);
  if (!key || !name.trim()) return;
  await sql(
    `insert into customers (venue_id, phone, name)
     values ($1, $2, $3)
     on conflict (venue_id, phone)
     do update set name = excluded.name, updated_at = now()`,
    [venueId, key, name.trim()],
  );
}

export async function lookupCustomer(
  phone: string,
  venueId?: string | null,
): Promise<CustomerLookup> {
  const key = phoneKey(phone);
  const empty: CustomerLookup = {
    known: false,
    name: null,
    visits: 0,
    no_shows: 0,
  };
  if (!key) return empty;
  const activeVenueId = await resolveVenueId(venueId);
  const counts = await sql<{ visits: number; no_shows: number }>(
    `select
       count(*) filter (where status in ('arrived', 'completed'))::int as visits,
       count(*) filter (where status = 'no_show')::int as no_shows
     from reservations
     where venue_id = $1
       and right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 9) = $2`,
    [activeVenueId, key],
  );
  const saved = await sql<{ name: string }>(
    "select name from customers where venue_id = $1 and phone = $2",
    [activeVenueId, key],
  );
  const latest = saved[0]
    ? []
    : await sql<{ guest_name: string }>(
        `select guest_name
         from reservations
         where venue_id = $1
           and right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 9) = $2
         order by reservation_date desc, reservation_time desc
         limit 1`,
        [activeVenueId, key],
      );
  const name = saved[0]?.name ?? latest[0]?.guest_name ?? null;
  const visits = counts[0]?.visits ?? 0;
  const noShows = counts[0]?.no_shows ?? 0;
  return {
    known: Boolean(name) || visits > 0 || noShows > 0,
    name,
    visits,
    no_shows: noShows,
  };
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

  const gap = turnGapMessage({
    reservations: existing,
    date: input.reservation_date,
    time: normalizeTime(input.reservation_time),
    tableIds,
  });
  if (gap) throw new TurnGapError(gap);

  const rows = await sql<{ id: string }>(
    `insert into reservations
      (reservation_date, reservation_time, guest_name, phone, email, pax, notes, booked_by, preferred_table_id, venue_id, source, confirm_token, guest_confirmed_at, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     returning id`,
    [
      input.reservation_date,
      normalizeTime(input.reservation_time),
      input.guest_name.trim(),
      input.phone?.trim() || null,
      input.email?.trim() || null,
      input.pax,
      input.notes?.trim() || null,
      input.booked_by?.trim() || null,
      input.preferred_table_id || null,
      venueId,
      input.source === "online" ? "online" : "staff",
      input.confirm_token || null,
      null,
      input.status === "arrived" ? "arrived" : "confirmed",
    ],
  );

  const id = rows[0].id;
  if (tableIds.length > 0) {
    await setReservationTables(id, tableIds);
  }
  await rememberCustomer(venueId, input.phone?.trim() || null, input.guest_name);

  const created = await getReservationsForDate(
    input.reservation_date,
    venueId,
  );
  return created.find((r) => r.id === id)!;
}

export async function setGuestConfirmed(id: string, confirmed: boolean): Promise<void> {
  await sql(
    confirmed
      ? "update reservations set guest_confirmed_at = coalesce(guest_confirmed_at, now()) where id = $1"
      : "update reservations set guest_confirmed_at = null where id = $1",
    [id],
  );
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

  const nextDate = (patch.reservation_date ?? mapDate(current.reservation_date)).slice(0, 10);
  const nextTime = normalizeTime(
    patch.reservation_time ?? mapTime(current.reservation_time),
  );
  const nextName = patch.guest_name?.trim() ?? current.guest_name;
  const nextPhone =
    patch.phone !== undefined
      ? patch.phone?.trim() || null
      : current.phone;
  const nextEmail =
    patch.email !== undefined ? patch.email?.trim() || null : current.email;
  const nextPax = patch.pax ?? current.pax;
  const nextNotes =
    patch.notes !== undefined ? patch.notes?.trim() || null : current.notes;
  const nextBookedBy =
    patch.booked_by !== undefined
      ? patch.booked_by?.trim() || null
      : current.booked_by;
  const nextPreferred =
    patch.preferred_table_id !== undefined
      ? patch.preferred_table_id || null
      : current.preferred_table_id;
  const nextStatus = patch.status ?? current.status;
  const dayList = await getReservationsForDate(nextDate, current.venue_id);
  const sourceDate = mapDate(current.reservation_date);
  const sourceList =
    sourceDate === nextDate
      ? dayList
      : await getReservationsForDate(sourceDate, current.venue_id);
  const currentTables = sourceList.find((item) => item.id === id)?.table_ids ?? [];
  const nextTables = patch.table_ids ?? currentTables;
  const timeChanged =
    patch.reservation_time != null &&
    normalizeTime(patch.reservation_time) !== normalizeTime(mapTime(current.reservation_time));
  const dateChanged =
    patch.reservation_date != null &&
    patch.reservation_date.slice(0, 10) !== mapDate(current.reservation_date);
  if ((patch.table_ids != null || timeChanged || dateChanged) && nextTables.length > 0) {
    const gap = turnGapMessage({
      reservations: dayList,
      date: nextDate,
      time: nextTime,
      tableIds: nextTables,
      ignoreId: id,
    });
    if (gap) throw new TurnGapError(gap);
  }

  await sql(
    `update reservations set
      reservation_date = $2,
      reservation_time = $3,
      guest_name = $4,
      phone = $5,
      email = $6,
      pax = $7,
      notes = $8,
      booked_by = $9,
      preferred_table_id = $10,
      status = $11
     where id = $1`,
    [
      id,
      nextDate,
      nextTime,
      nextName,
      nextPhone,
      nextEmail,
      nextPax,
      nextNotes,
      nextBookedBy,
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

  await rememberCustomer(current.venue_id, nextPhone, nextName);

  const list = await getReservationsForDate(nextDate, current.venue_id);
  return list.find((r) => r.id === id) ?? null;
}

function replaceTableId(tableIds: string[], fromId: string, toId: string) {
  const next = tableIds.map((id) => (id === fromId ? toId : id));
  return [...new Set(next)];
}

/** Swap one table of each reservation. Both bookings change tables. */
export async function swapReservationTables(input: {
  venueId: string;
  reservationId: string;
  fromTableId: string;
  toTableId: string;
}): Promise<{ moved: Reservation; swapped: Reservation }> {
  if (input.fromTableId === input.toTableId) {
    throw new Error("Elige otra mesa para intercambiar");
  }
  if (!(await tablesBelongToVenue([input.fromTableId, input.toTableId], input.venueId))) {
    throw new Error("Esas mesas no son de este bar");
  }

  const sourceRows = await sql<ReservationRow>(
    "select * from reservations where id = $1 and venue_id = $2",
    [input.reservationId, input.venueId],
  );
  if (sourceRows.length === 0) throw new Error("Reserva no encontrada");
  const sourceDate = mapDate(sourceRows[0].reservation_date);
  const dayList = await getReservationsForDate(sourceDate, input.venueId);
  const source = dayList.find((item) => item.id === input.reservationId);
  if (!source) throw new Error("Reserva no encontrada");
  if (!source.table_ids.includes(input.fromTableId)) {
    throw new Error("Esa reserva ya no está en esa mesa");
  }

  const other = dayList.find(
    (item) =>
      item.id !== source.id &&
      item.table_ids.includes(input.toTableId) &&
      item.status !== "cancelled" &&
      item.status !== "completed" &&
      item.status !== "no_show" &&
      timesConflict(item.reservation_time, source.reservation_time),
  );
  if (!other) {
    throw new Error("Esa mesa no tiene otra reserva para intercambiar");
  }

  const nextSourceTables = replaceTableId(
    source.table_ids,
    input.fromTableId,
    input.toTableId,
  );
  const nextOtherTables = replaceTableId(
    other.table_ids,
    input.toTableId,
    input.fromTableId,
  );
  const ignoreIds = [source.id, other.id];
  const sourceGap = turnGapMessage({
    reservations: dayList,
    date: sourceDate,
    time: source.reservation_time,
    tableIds: nextSourceTables,
    ignoreIds,
  });
  if (sourceGap) throw new TurnGapError(sourceGap);
  const otherGap = turnGapMessage({
    reservations: dayList,
    date: sourceDate,
    time: other.reservation_time,
    tableIds: nextOtherTables,
    ignoreIds,
  });
  if (otherGap) throw new TurnGapError(otherGap);

  await setReservationTables(source.id, nextSourceTables);
  await setReservationTables(other.id, nextOtherTables);
  if (source.preferred_table_id === input.fromTableId) {
    await sql("update reservations set preferred_table_id = $2 where id = $1", [
      source.id,
      input.toTableId,
    ]);
  }
  if (other.preferred_table_id === input.toTableId) {
    await sql("update reservations set preferred_table_id = $2 where id = $1", [
      other.id,
      input.fromTableId,
    ]);
  }

  const updated = await getReservationsForDate(sourceDate, input.venueId);
  const moved = updated.find((item) => item.id === source.id);
  const swapped = updated.find((item) => item.id === other.id);
  if (!moved || !swapped) throw new Error("No se pudo intercambiar las mesas");
  return { moved, swapped };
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
      Math.round(
        Math.min(2400, Math.max(400, Number(patch.width ?? row.width) || 900)),
      ),
      Math.round(
        Math.min(1800, Math.max(320, Number(patch.height ?? row.height) || 640)),
      ),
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
  service_date?: string | null;
  service_shift?: ServiceShift | null;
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

  const serviceDate = calendarDate(input.service_date);
  const serviceShift = serviceDate
    ? input.service_shift === "night"
      ? "night"
      : "day"
    : null;
  const rows = await sql<TableRow>(
    `insert into dining_tables (
       room_id, label, x, y, width, height, seats, min_seats,
       shape, size_preset, height_preset, orientation, service_date, service_shift
     )
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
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
      presets.orientation,
      serviceDate,
      serviceShift,
    ],
  );

  return normalizeTableRow(rows[0]);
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
      | "orientation"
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
  const nextLabel = patch.label?.trim() || row.label;
  if (nextLabel !== row.label) {
    const duplicates = await sql<{ id: string }>(
      `select t.id
       from dining_tables t
       join rooms r on r.id = t.room_id
       where r.venue_id = (select venue_id from rooms where id = $1)
         and t.label = $2
         and t.id <> $3
         and (
           $4::date is null
           or t.service_date is null
           or (
             t.service_date = $4::date
             and coalesce(t.service_shift, 'day') = coalesce($5, 'day')
           )
         )
       limit 1`,
      [
        row.room_id,
        nextLabel,
        id,
        row.service_date ?? null,
        row.service_shift ?? null,
      ],
    );
    if (duplicates.length > 0) {
      throw new Error(`El nombre ${nextLabel} ya lo tiene otra mesa`);
    }
  }
  const next = withPresetDimensions({
    size_preset: patch.size_preset ?? row.size_preset,
    height_preset: patch.height_preset ?? row.height_preset,
    shape: patch.shape ?? row.shape,
    orientation: patch.orientation ?? row.orientation,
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
      height_preset = $12,
      orientation = $13
     where id = $1
     returning *`,
    [
      id,
      patch.room_id ?? row.room_id,
      nextLabel,
      patch.x ?? row.x,
      patch.y ?? row.y,
      next.width,
      next.height,
      next.seats,
      next.min_seats,
      next.shape,
      next.size_preset,
      next.height_preset,
      next.orientation,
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

type FixtureRow = {
  id: string;
  room_id: string;
  kind: string;
  text: string | null;
  x: number | string;
  y: number | string;
  width: number | string;
  height: number | string;
};

const FIXTURE_DEFAULTS: Record<
  FloorFixtureKind,
  { width: number; height: number; text: string }
> = {
  wall: { width: 110, height: 8, text: "" },
  column: { width: 14, height: 14, text: "" },
  label: { width: 140, height: 36, text: "Texto" },
};

function normalizeFixtureRow(row: FixtureRow): FloorFixture {
  const kind = (["wall", "column", "label"].includes(row.kind)
    ? row.kind
    : "wall") as FloorFixtureKind;
  return {
    id: String(row.id),
    room_id: String(row.room_id),
    kind,
    text: row.text ?? "",
    x: Number(row.x),
    y: Number(row.y),
    width: Number(row.width),
    height: Number(row.height),
  };
}

export async function createFloorFixture(input: {
  room_id: string;
  kind: FloorFixtureKind;
  x?: number;
  y?: number;
  text?: string;
}): Promise<FloorFixture> {
  const defaults = FIXTURE_DEFAULTS[input.kind] ?? FIXTURE_DEFAULTS.wall;
  const rows = await sql<FixtureRow>(
    `insert into floor_fixtures (room_id, kind, text, x, y, width, height)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning *`,
    [
      input.room_id,
      input.kind,
      input.text?.trim() || defaults.text,
      input.x ?? 48,
      input.y ?? 48,
      defaults.width,
      defaults.height,
    ],
  );
  return normalizeFixtureRow(rows[0]);
}

export async function updateFloorFixture(
  id: string,
  patch: Partial<Pick<FloorFixture, "text" | "x" | "y" | "width" | "height">>,
): Promise<FloorFixture | null> {
  const current = await sql<FixtureRow>(
    "select * from floor_fixtures where id = $1",
    [id],
  );
  if (current.length === 0) return null;
  const row = normalizeFixtureRow(current[0]);
  const rows = await sql<FixtureRow>(
    `update floor_fixtures set
      text = $2,
      x = $3,
      y = $4,
      width = $5,
      height = $6
     where id = $1
     returning *`,
    [
      id,
      patch.text ?? row.text,
      patch.x ?? row.x,
      patch.y ?? row.y,
      patch.width ?? row.width,
      patch.height ?? row.height,
    ],
  );
  return rows[0] ? normalizeFixtureRow(rows[0]) : null;
}

export async function deleteFloorFixture(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from floor_fixtures where id = $1 returning id",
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
  if (input.table_ids.length < 2) {
    throw new Error("Una combinación necesita al menos dos mesas");
  }
  const venueId = await resolveVenueId(input.venue_id);
  const wanted = [...new Set(input.table_ids)].sort();
  const members = await sql<{
    combination_id: string;
    table_id: string;
  }>(
    `select m.combination_id, m.table_id
     from table_combination_members m
     join table_combinations c on c.id = m.combination_id
     where c.venue_id = $1`,
    [venueId],
  );
  const byCombo = new Map<string, string[]>();
  for (const member of members) {
    const ids = byCombo.get(member.combination_id) ?? [];
    ids.push(member.table_id);
    byCombo.set(member.combination_id, ids);
  }
  for (const ids of byCombo.values()) {
    const current = [...new Set(ids)].sort();
    if (
      current.length === wanted.length &&
      current.every((id, index) => id === wanted[index])
    ) {
      throw new Error("Ya existe");
    }
  }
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

export async function joinTablesForDate(input: {
  date: string;
  shift: ServiceShift;
  tableIds: string[];
  venueId?: string | null;
}): Promise<void> {
  const layoutDate = input.date.slice(0, 10);
  const shift = asShift(input.shift);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(layoutDate)) {
    throw new Error("Fecha no válida");
  }
  if (!shift) throw new Error("Elige día o noche");
  const requested = [...new Set(input.tableIds)];
  if (requested.length < 2) {
    throw new Error("Selecciona al menos dos mesas");
  }

  const requestedPlaceholders = requested
    .map((_, index) => `$${index + 1}`)
    .join(", ");
  const selectedRows = await sql<TableRow>(
    `select * from dining_tables where id in (${requestedPlaceholders})`,
    requested,
  );
  if (selectedRows.length < 2) {
    throw new Error("Selecciona al menos dos mesas");
  }
  const roomIds = new Set(selectedRows.map((row) => row.room_id));
  if (roomIds.size > 1) {
    throw new Error("Las mesas tienen que estar en el mismo salón");
  }

  const rooms = await sql<RoomRow>("select * from rooms where id = $1", [
    selectedRows[0].room_id,
  ]);
  const room = rooms[0];
  if (!room) throw new Error("Salón no encontrado");
  await resolveVenueId(input.venueId ?? room.venue_id);

  const existing = await sql<DailyLayoutRow>(
    `select table_id, x, y, group_id::text as group_id
     from daily_table_layouts
     where layout_date = $1 and shift = $2 and table_id in (${requested
       .map((_, index) => `$${index + 3}`)
       .join(", ")})`,
    [layoutDate, shift, ...requested],
  );
  const groupIds = [...new Set(existing.map((row) => row.group_id))];
  let grouped: DailyLayoutRow[] = [];
  if (groupIds.length > 0) {
    grouped = await sql<DailyLayoutRow>(
      `select table_id, x, y, group_id::text as group_id
       from daily_table_layouts
       where layout_date = $1 and shift = $2 and group_id in (${groupIds
         .map((_, index) => `$${index + 3}`)
         .join(", ")})`,
      [layoutDate, shift, ...groupIds],
    );
  }

  const allIds = [
    ...new Set([...requested, ...grouped.map((row) => row.table_id)]),
  ];
  const allRows =
    allIds.length === selectedRows.length
      ? selectedRows
      : await sql<TableRow>(
          `select * from dining_tables where id in (${allIds
            .map((_, index) => `$${index + 1}`)
            .join(", ")})`,
          allIds,
        );
  const dailyPos = new Map<string, { x: number; y: number }>();
  for (const row of [...existing, ...grouped]) {
    dailyPos.set(row.table_id, { x: Number(row.x), y: Number(row.y) });
  }

  const placed = allRows.map((row) => {
    const table = normalizeTableRow(row);
    const daily = dailyPos.get(table.id);
    return {
      ...table,
      x: daily?.x ?? table.x,
      y: daily?.y ?? table.y,
    };
  });
  const positions = arrangeJoined(placed, {
    width: Number(room.width),
    height: Number(room.height),
  });
  const groupId = crypto.randomUUID();
  for (const position of positions) {
    await sql(
      `insert into daily_table_layouts (layout_date, shift, table_id, x, y, group_id)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (layout_date, shift, table_id)
       do update set x = excluded.x, y = excluded.y, group_id = excluded.group_id`,
      [layoutDate, shift, position.id, position.x, position.y, groupId],
    );
  }
}

export async function splitTablesForDate(
  date: string,
  shift: ServiceShift,
  tableIds: string[],
): Promise<void> {
  const layoutDate = date.slice(0, 10);
  const layoutShift = asShift(shift);
  const requested = [...new Set(tableIds)];
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(layoutDate) ||
    !layoutShift ||
    requested.length === 0
  ) {
    return;
  }

  const groups = await sql<{ group_id: string }>(
    `select distinct group_id::text as group_id
     from daily_table_layouts
     where layout_date = $1 and shift = $2 and table_id in (${requested
       .map((_, index) => `$${index + 3}`)
       .join(", ")})`,
    [layoutDate, layoutShift, ...requested],
  );
  if (groups.length === 0) return;

  await sql(
    `delete from daily_table_layouts
     where layout_date = $1 and shift = $2 and group_id in (${groups
       .map((_, index) => `$${index + 3}`)
       .join(", ")})`,
    [layoutDate, layoutShift, ...groups.map((group) => group.group_id)],
  );
}

export async function placeJoinedTablesForDate(input: {
  date: string;
  shift: ServiceShift;
  groupId: string;
  tables: Array<{
    id: string;
    x: number;
    y: number;
    orientation: "horizontal" | "vertical" | null;
  }>;
}): Promise<void> {
  const layoutDate = input.date.slice(0, 10);
  const shift = asShift(input.shift);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(layoutDate)) {
    throw new Error("Fecha no válida");
  }
  if (!shift) throw new Error("Elige día o noche");
  if (!/^[0-9a-f-]{36}$/i.test(input.groupId)) {
    throw new Error("Ese grupo no está junto en este turno");
  }
  const rows = await sql<{ table_id: string }>(
    `select table_id
     from daily_table_layouts
     where layout_date = $1 and shift = $2 and group_id = $3`,
    [layoutDate, shift, input.groupId],
  );
  const allowed = new Set(rows.map((row) => row.table_id));
  const sent = new Set(input.tables.map((table) => table.id));
  if (
    allowed.size < 2 ||
    allowed.size !== sent.size ||
    [...allowed].some((id) => !sent.has(id))
  ) {
    throw new Error("Ese grupo no está junto en este turno");
  }
  for (const table of input.tables) {
    if (!Number.isFinite(table.x) || !Number.isFinite(table.y)) {
      throw new Error("La posición no es válida");
    }
    const orientation =
      table.orientation === "vertical" || table.orientation === "horizontal"
        ? table.orientation
        : null;
    await sql(
      `update daily_table_layouts
       set x = $4, y = $5, orientation = $6
       where layout_date = $1 and shift = $2 and table_id = $3 and group_id = $7`,
      [layoutDate, shift, table.id, table.x, table.y, orientation, input.groupId],
    );
  }
}

export async function placeTableForDate(input: {
  date: string;
  shift: ServiceShift;
  tableId: string;
  x: number;
  y: number;
  orientation: "horizontal" | "vertical" | null;
}): Promise<void> {
  const layoutDate = input.date.slice(0, 10);
  const shift = asShift(input.shift);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(layoutDate)) {
    throw new Error("Fecha no válida");
  }
  if (!shift) throw new Error("Elige día o noche");
  if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) {
    throw new Error("La posición no es válida");
  }
  const peers = await sql<{ table_id: string }>(
    `select peer.table_id
     from daily_table_layouts mine
     join daily_table_layouts peer
       on peer.layout_date = mine.layout_date
      and peer.shift = mine.shift
      and peer.group_id = mine.group_id
     where mine.layout_date = $1 and mine.shift = $2 and mine.table_id = $3`,
    [layoutDate, shift, input.tableId],
  );
  if (peers.length >= 2) {
    throw new Error("Esa mesa está junta en este turno. Muévela con las demás.");
  }
  const orientation =
    input.orientation === "vertical" || input.orientation === "horizontal"
      ? input.orientation
      : null;
  const groupId = crypto.randomUUID();
  await sql(
    `insert into daily_table_layouts (layout_date, shift, table_id, x, y, group_id, orientation)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (layout_date, shift, table_id)
     do update set x = excluded.x, y = excluded.y, orientation = excluded.orientation`,
    [layoutDate, shift, input.tableId, input.x, input.y, groupId, orientation],
  );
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
