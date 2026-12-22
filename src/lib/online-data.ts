import { randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import type { MailSettings } from "@/lib/mail";
import { mailConfigProblem, normalizeSmtpPassword, renderMail, sendMail } from "@/lib/mail";
import {
  assignOnlineTables,
  canSeatPax,
  datesForScope,
  DEFAULT_CONFIRM_BODY,
  DEFAULT_CONFIRM_SUBJECT,
  DEFAULT_DAY_BODY,
  DEFAULT_DAY_SUBJECT,
  DEFAULT_PRIVACY,
  DEFAULT_REVIEW_BODY,
  DEFAULT_REVIEW_SUBJECT,
  defaultShiftRules,
  fillTemplate,
  formatSpanishDate,
  isoWeekday,
  madridClockMinutes,
  madridToday,
  phoneOnlyMessage,
  slotsInWindow,
  type OnlineScope,
  type OnlineShiftRule,
} from "@/lib/online";
import {
  createReservation,
  getFloorState,
  getReservationsForDate,
  getVenue,
} from "@/lib/data";
import { normalizeTime, shiftForTime, timeToMinutes, type ServiceShift } from "@/lib/time";
import type { Venue } from "@/lib/types";

type ShiftRow = {
  weekday: number | null;
  service_date: string | Date | null;
  shift: ServiceShift;
  is_open: boolean;
  opens_at: string;
  closes_at: string;
  slots: string[] | null;
};

export type OnlineMailPublic = {
  from_name: string;
  from_email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_password_set: boolean;
  confirm_subject: string;
  confirm_body: string;
  day_subject: string;
  day_body: string;
  review_subject: string;
  review_body: string;
  review_url: string;
  privacy_text: string;
};

type MailRow = MailSettings & {
  confirm_subject: string;
  confirm_body: string;
  day_subject: string;
  day_body: string;
  review_subject: string;
  review_body: string;
  review_url: string;
  privacy_text: string;
};

function mapDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const yyyy = value.getFullYear();
  const mm = String(value.getMonth() + 1).padStart(2, "0");
  const dd = String(value.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function asRule(row: ShiftRow, weekday: number): OnlineShiftRule {
  const shift = row.shift;
  const opens = normalizeTime(row.opens_at);
  const closes = normalizeTime(row.closes_at);
  const allowed = new Set(slotsInWindow(opens, closes, shift));
  const slots = (row.slots ?? []).map((slot) => normalizeTime(slot)).filter((slot) => allowed.has(slot));
  return {
    weekday,
    shift,
    is_open: row.is_open,
    opens_at: opens,
    closes_at: closes,
    slots,
  };
}

export async function venueBySlug(slug: string): Promise<Venue | null> {
  const rows = await sql<Venue>(
    "select id, name, slug from venues where slug = $1",
    [slug],
  );
  return rows[0] ?? null;
}

export async function blockedTableIds(
  venueId: string,
  date: string,
): Promise<{ blocked: string[]; forever: string[] }> {
  const rows = await sql<{ table_id: string; block_date: string | Date | null }>(
    `select table_id, block_date
     from table_blocks
     where venue_id = $1
       and (block_date = $2::date or block_date is null)`,
    [venueId, date],
  );
  const opens = new Set(
    (
      await sql<{ table_id: string }>(
        `select table_id from table_day_opens
         where venue_id = $1 and open_date = $2::date`,
        [venueId, date],
      )
    ).map((row) => row.table_id),
  );
  const blocked = new Set<string>();
  const forever = new Set<string>();
  for (const row of rows) {
    if (opens.has(row.table_id)) continue;
    blocked.add(row.table_id);
    if (!row.block_date) forever.add(row.table_id);
  }
  return { blocked: [...blocked], forever: [...forever] };
}

export type CalendarShift = {
  is_open: boolean;
  custom: boolean;
  opens_at: string;
  closes_at: string;
  slots: string[];
};

export type CalendarDay = {
  date: string;
  label: string;
  weekday: number;
  day: CalendarShift;
  night: CalendarShift;
};

export async function loadCalendar(
  venueId: string,
  month: string,
): Promise<CalendarDay[]> {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error("Mes no válido");
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const from = `${match[1]}-${match[2]}-01`;
  const last = new Date(year, monthNumber, 0).getDate();
  const to = `${match[1]}-${match[2]}-${String(last).padStart(2, "0")}`;
  const rows = await sql<ShiftRow>(
    `select weekday, service_date, shift, is_open, opens_at, closes_at, slots
     from online_shifts
     where venue_id = $1
       and (
         service_date is null
         or (service_date >= $2::date and service_date <= $3::date)
       )`,
    [venueId, from, to],
  );
  const days: CalendarDay[] = [];
  for (let day = 1; day <= last; day += 1) {
    const date = `${match[1]}-${match[2]}-${String(day).padStart(2, "0")}`;
    const weekday = isoWeekday(date);
    days.push({
      date,
      label: formatSpanishDate(date),
      weekday,
      day: calendarShift(rows, date, weekday, "day"),
      night: calendarShift(rows, date, weekday, "night"),
    });
  }
  return days;
}

function calendarShift(
  rows: ShiftRow[],
  date: string,
  weekday: number,
  shift: ServiceShift,
): CalendarShift {
  const dated = rows.find(
    (row) => mapDate(row.service_date) === date && row.shift === shift,
  );
  const weekly = rows.find(
    (row) =>
      row.service_date == null && row.weekday === weekday && row.shift === shift,
  );
  const chosen = dated ?? weekly;
  if (!chosen) {
    const opens = shift === "day" ? "13:00" : "20:00";
    const closes = shift === "day" ? "16:30" : "23:00";
    return {
      is_open: false,
      custom: false,
      opens_at: opens,
      closes_at: closes,
      slots: slotsInWindow(opens, closes, shift),
    };
  }
  const rule = asRule(chosen, weekday);
  return {
    is_open: rule.is_open,
    custom: Boolean(dated),
    opens_at: rule.opens_at,
    closes_at: rule.closes_at,
    slots: rule.slots,
  };
}

export async function saveDateSlots(
  venueId: string,
  date: string,
  shift: ServiceShift,
  slots: string[],
): Promise<void> {
  const current = await shiftForDate(venueId, date, shift);
  const opens = normalizeTime(current?.opens_at ?? (shift === "day" ? "13:00" : "20:00"));
  const closes = normalizeTime(current?.closes_at ?? (shift === "day" ? "16:30" : "23:00"));
  const allowed = new Set(slotsInWindow(opens, closes, shift));
  const clean = [...new Set(slots.map((slot) => normalizeTime(slot)))]
    .filter((slot) => allowed.has(slot))
    .sort();
  await sql(
    `insert into online_shifts
      (venue_id, service_date, shift, is_open, opens_at, closes_at, slots)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (venue_id, service_date, shift) where service_date is not null
     do update set slots = excluded.slots`,
    [venueId, date, shift, current?.is_open ?? false, opens, closes, clean],
  );
}

export async function saveDateShift(
  venueId: string,
  date: string,
  shift: ServiceShift,
  isOpen: boolean,
): Promise<void> {
  const existing = await sql<{ id: string }>(
    `select id from online_shifts
     where venue_id = $1 and service_date = $2::date and shift = $3`,
    [venueId, date, shift],
  );
  if (existing.length > 0) {
    await sql(
      `update online_shifts set is_open = $4
       where venue_id = $1 and service_date = $2::date and shift = $3`,
      [venueId, date, shift, isOpen],
    );
    return;
  }
  const weekday = isoWeekday(date);
  const template = await sql<ShiftRow>(
    `select weekday, service_date, shift, is_open, opens_at, closes_at, slots
     from online_shifts
     where venue_id = $1 and service_date is null and weekday = $2 and shift = $3`,
    [venueId, weekday, shift],
  );
  const base = template[0];
  const opens = normalizeTime(base?.opens_at ?? (shift === "day" ? "13:00" : "20:00"));
  const closes = normalizeTime(base?.closes_at ?? (shift === "day" ? "16:30" : "23:00"));
  const allowed = new Set(slotsInWindow(opens, closes, shift));
  const slots = (base?.slots ?? [...allowed])
    .map((slot) => normalizeTime(slot))
    .filter((slot) => allowed.has(slot));
  await sql(
    `insert into online_shifts
      (venue_id, service_date, shift, is_open, opens_at, closes_at, slots)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (venue_id, service_date, shift) where service_date is not null
     do update set
       is_open = excluded.is_open,
       opens_at = excluded.opens_at,
       closes_at = excluded.closes_at,
       slots = excluded.slots`,
    [venueId, date, shift, isOpen, opens, closes, slots],
  );
}

export async function clearDateShifts(venueId: string, date: string): Promise<void> {
  await sql(
    "delete from online_shifts where venue_id = $1 and service_date = $2::date",
    [venueId, date],
  );
}

export async function loadShiftRules(venueId: string): Promise<OnlineShiftRule[]> {
  const rows = await sql<ShiftRow>(
    `select weekday, service_date, shift, is_open, opens_at, closes_at, slots
     from online_shifts
     where venue_id = $1 and service_date is null`,
    [venueId],
  );
  const base = defaultShiftRules();
  for (const row of rows) {
    if (!row.weekday) continue;
    const index = base.findIndex(
      (rule) => rule.weekday === row.weekday && rule.shift === row.shift,
    );
    if (index >= 0) base[index] = asRule(row, row.weekday);
  }
  return base;
}

export async function shiftForDate(
  venueId: string,
  date: string,
  shift: ServiceShift,
): Promise<OnlineShiftRule | null> {
  const weekday = isoWeekday(date);
  const rows = await sql<ShiftRow>(
    `select weekday, service_date, shift, is_open, opens_at, closes_at, slots
     from online_shifts
     where venue_id = $1
       and shift = $2
       and (
         service_date = $3::date
         or (service_date is null and weekday = $4)
       )`,
    [venueId, shift, date, weekday],
  );
  const dated = rows.find((row) => mapDate(row.service_date) === date);
  const chosen = dated ?? rows.find((row) => row.service_date == null);
  if (!chosen) return null;
  return asRule(chosen, weekday);
}

export async function applyShiftRules(
  venueId: string,
  rules: OnlineShiftRule[],
  scope: OnlineScope,
  today = madridToday(),
): Promise<void> {
  const clean = rules.map((rule) => {
    const opens = normalizeTime(rule.opens_at);
    const closes = normalizeTime(rule.closes_at);
    const allowed = new Set(slotsInWindow(opens, closes, rule.shift));
    return {
      ...rule,
      opens_at: opens,
      closes_at: closes,
      slots: [...new Set(rule.slots.map((slot) => normalizeTime(slot)))].filter((slot) =>
        allowed.has(slot),
      ),
      is_open: Boolean(rule.is_open),
    };
  });

  if (scope === "forever") {
    await sql("delete from online_shifts where venue_id = $1 and service_date is null", [
      venueId,
    ]);
    for (const rule of clean) {
      await sql(
        `insert into online_shifts
          (venue_id, weekday, shift, is_open, opens_at, closes_at, slots)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          venueId,
          rule.weekday,
          rule.shift,
          rule.is_open,
          rule.opens_at,
          rule.closes_at,
          rule.slots,
        ],
      );
    }
    await sql(
      `update online_shifts as dated
       set opens_at = weekly.opens_at,
           closes_at = weekly.closes_at,
           slots = weekly.slots
       from online_shifts as weekly
       where dated.venue_id = $1
         and dated.service_date is not null
         and weekly.venue_id = dated.venue_id
         and weekly.service_date is null
         and weekly.weekday = extract(isodow from dated.service_date)::int
         and weekly.shift = dated.shift`,
      [venueId],
    );
    return;
  }

  const dates = datesForScope(scope, today);
  const existing = await sql<{ service_date: string | Date }>(
    `select distinct service_date
     from online_shifts
     where venue_id = $1 and service_date = any($2::date[])`,
    [venueId, dates],
  );
  const kept = new Set(
    existing.map((row) => mapDate(row.service_date)).filter((date): date is string => Boolean(date)),
  );
  for (const date of dates) {
    const weekday = isoWeekday(date);
    for (const rule of clean.filter((item) => item.weekday === weekday)) {
      if (kept.has(date)) {
        await sql(
          `update online_shifts
           set opens_at = $4, closes_at = $5, slots = $6
           where venue_id = $1 and service_date = $2::date and shift = $3`,
          [venueId, date, rule.shift, rule.opens_at, rule.closes_at, rule.slots],
        );
        continue;
      }
      await sql(
        `insert into online_shifts
          (venue_id, service_date, shift, is_open, opens_at, closes_at, slots)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          venueId,
          date,
          rule.shift,
          rule.is_open,
          rule.opens_at,
          rule.closes_at,
          rule.slots,
        ],
      );
    }
  }
}

function shiftISODate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(year, month - 1, day + days);
  const yyyy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, "0");
  const dd = String(next.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function fallbackShift(weekday: number, shift: ServiceShift): OnlineShiftRule {
  const opens = shift === "day" ? "13:00" : "20:00";
  const closes = shift === "day" ? "16:30" : "23:00";
  return {
    weekday,
    shift,
    is_open: false,
    opens_at: opens,
    closes_at: closes,
    slots: slotsInWindow(opens, closes, shift),
  };
}

async function upsertWeeklyShift(venueId: string, rule: OnlineShiftRule) {
  await sql(
    `insert into online_shifts
      (venue_id, weekday, shift, is_open, opens_at, closes_at, slots)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (venue_id, weekday, shift) where service_date is null
     do update set
       is_open = excluded.is_open,
       opens_at = excluded.opens_at,
       closes_at = excluded.closes_at,
       slots = excluded.slots`,
    [
      venueId,
      rule.weekday,
      rule.shift,
      rule.is_open,
      rule.opens_at,
      rule.closes_at,
      rule.slots,
    ],
  );
}

async function insertDatedShiftIfMissing(
  venueId: string,
  date: string,
  rule: OnlineShiftRule,
) {
  await sql(
    `insert into online_shifts
      (venue_id, service_date, shift, is_open, opens_at, closes_at, slots)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (venue_id, service_date, shift) where service_date is not null
     do nothing`,
    [
      venueId,
      date,
      rule.shift,
      rule.is_open,
      rule.opens_at,
      rule.closes_at,
      rule.slots,
    ],
  );
}

/** Copia el horario de este día a todos los mismos días de la semana desde aquí en adelante. */
export async function applyWeekdayFromDate(
  venueId: string,
  date: string,
): Promise<void> {
  const layoutDate = date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(layoutDate)) {
    throw new Error("Elige un día");
  }
  const weekday = isoWeekday(layoutDate);
  const weekly = await loadShiftRules(venueId);
  const oldDay =
    weekly.find((rule) => rule.weekday === weekday && rule.shift === "day") ??
    fallbackShift(weekday, "day");
  const oldNight =
    weekly.find((rule) => rule.weekday === weekday && rule.shift === "night") ??
    fallbackShift(weekday, "night");
  const newDay = (await shiftForDate(venueId, layoutDate, "day")) ?? oldDay;
  const newNight = (await shiftForDate(venueId, layoutDate, "night")) ?? oldNight;

  const pastStart = shiftISODate(layoutDate, -730);
  for (
    let cursor = pastStart;
    cursor < layoutDate;
    cursor = shiftISODate(cursor, 1)
  ) {
    if (isoWeekday(cursor) !== weekday) continue;
    await insertDatedShiftIfMissing(venueId, cursor, { ...oldDay, weekday });
    await insertDatedShiftIfMissing(venueId, cursor, { ...oldNight, weekday });
  }

  await upsertWeeklyShift(venueId, { ...newDay, weekday, shift: "day" });
  await upsertWeeklyShift(venueId, { ...newNight, weekday, shift: "night" });

  await sql(
    `delete from online_shifts
     where venue_id = $1
       and service_date >= $2::date
       and extract(isodow from service_date)::int = $3`,
    [venueId, layoutDate, weekday],
  );
}

export async function setDayBlock(
  venueId: string,
  tableId: string,
  date: string,
  blocked: boolean,
): Promise<void> {
  if (blocked) {
    await sql(
      `delete from table_day_opens
       where venue_id = $1 and table_id = $2 and open_date = $3::date`,
      [venueId, tableId, date],
    );
    await sql(
      `insert into table_blocks (venue_id, table_id, block_date)
       values ($1, $2, $3)
       on conflict (table_id, block_date) where block_date is not null do nothing`,
      [venueId, tableId, date],
    );
    return;
  }
  await sql(
    `delete from table_blocks
     where venue_id = $1 and table_id = $2 and block_date = $3::date`,
    [venueId, tableId, date],
  );
  await sql(
    `insert into table_day_opens (venue_id, table_id, open_date)
     values ($1, $2, $3)
     on conflict (table_id, open_date) do nothing`,
    [venueId, tableId, date],
  );
}

export async function applyTableBlocks(
  venueId: string,
  tableIds: string[],
  scope: OnlineScope,
  today = madridToday(),
): Promise<void> {
  const ids = [...new Set(tableIds)];
  if (ids.length === 0) throw new Error("Elige al menos una mesa");
  if (scope === "forever") {
    await sql(
      `insert into table_blocks (venue_id, table_id, block_date)
       select $1, id, null
       from unnest($2::uuid[]) as id
       on conflict (table_id) where block_date is null do nothing`,
      [venueId, ids],
    );
    return;
  }
  const dates = datesForScope(scope, today);
  await sql(
    `insert into table_blocks (venue_id, table_id, block_date)
     select $1, t.id, d.day
     from unnest($2::uuid[]) as t(id)
     cross join unnest($3::date[]) as d(day)
     on conflict (table_id, block_date) where block_date is not null do nothing`,
    [venueId, ids, dates],
  );
}

export async function clearForeverBlocks(
  venueId: string,
  tableIds: string[],
): Promise<void> {
  await sql(
    `delete from table_blocks
     where venue_id = $1 and table_id = any($2::uuid[]) and block_date is null`,
    [venueId, tableIds],
  );
}

function defaultMail(): MailRow {
  return {
    from_name: "",
    from_email: "",
    smtp_host: "",
    smtp_port: 587,
    smtp_user: "",
    smtp_password: "",
    confirm_subject: DEFAULT_CONFIRM_SUBJECT,
    confirm_body: DEFAULT_CONFIRM_BODY,
    day_subject: DEFAULT_DAY_SUBJECT,
    day_body: DEFAULT_DAY_BODY,
    review_subject: DEFAULT_REVIEW_SUBJECT,
    review_body: DEFAULT_REVIEW_BODY,
    review_url: "",
    privacy_text: DEFAULT_PRIVACY,
  };
}

export async function getMailRow(venueId: string): Promise<MailRow> {
  const rows = await sql<MailRow>("select * from online_mail where venue_id = $1", [
    venueId,
  ]);
  return rows[0] ?? defaultMail();
}

export function publicMail(row: MailRow): OnlineMailPublic {
  return {
    from_name: row.from_name,
    from_email: row.from_email,
    smtp_host: row.smtp_host,
    smtp_port: row.smtp_port || 587,
    smtp_user: row.smtp_user,
    smtp_password_set: Boolean(row.smtp_password),
    confirm_subject: row.confirm_subject || DEFAULT_CONFIRM_SUBJECT,
    confirm_body: row.confirm_body || DEFAULT_CONFIRM_BODY,
    day_subject: row.day_subject || DEFAULT_DAY_SUBJECT,
    day_body: row.day_body || DEFAULT_DAY_BODY,
    review_subject: row.review_subject || DEFAULT_REVIEW_SUBJECT,
    review_body: row.review_body || DEFAULT_REVIEW_BODY,
    review_url: row.review_url || "",
    privacy_text: row.privacy_text || DEFAULT_PRIVACY,
  };
}

export async function saveMail(
  venueId: string,
  input: OnlineMailPublic & { smtp_password?: string },
): Promise<OnlineMailPublic> {
  const current = await getMailRow(venueId);
  const smtpHost = input.smtp_host.trim();
  const incomingPassword = normalizeSmtpPassword(smtpHost, input.smtp_password ?? "");
  const password = incomingPassword || current.smtp_password;
  const fromEmail = input.from_email.trim();
  const row: MailRow = {
    from_name: input.from_name.trim(),
    from_email: fromEmail,
    smtp_host: smtpHost,
    smtp_port: Number(input.smtp_port) || 587,
    smtp_user: input.smtp_user.trim() || fromEmail,
    smtp_password: password,
    confirm_subject: input.confirm_subject.trim() || DEFAULT_CONFIRM_SUBJECT,
    confirm_body: input.confirm_body.trim() || DEFAULT_CONFIRM_BODY,
    day_subject: input.day_subject.trim() || DEFAULT_DAY_SUBJECT,
    day_body: input.day_body.trim() || DEFAULT_DAY_BODY,
    review_subject: input.review_subject?.trim() || DEFAULT_REVIEW_SUBJECT,
    review_body: input.review_body?.trim() || DEFAULT_REVIEW_BODY,
    review_url: input.review_url?.trim() || "",
    privacy_text: input.privacy_text?.trim() || DEFAULT_PRIVACY,
  };
  await sql(
    `insert into online_mail (
      venue_id, from_name, from_email, smtp_host, smtp_port, smtp_user, smtp_password,
      confirm_subject, confirm_body, day_subject, day_body,
      review_subject, review_body, review_url, privacy_text
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    on conflict (venue_id) do update set
      from_name = excluded.from_name,
      from_email = excluded.from_email,
      smtp_host = excluded.smtp_host,
      smtp_port = excluded.smtp_port,
      smtp_user = excluded.smtp_user,
      smtp_password = excluded.smtp_password,
      confirm_subject = excluded.confirm_subject,
      confirm_body = excluded.confirm_body,
      day_subject = excluded.day_subject,
      day_body = excluded.day_body,
      review_subject = excluded.review_subject,
      review_body = excluded.review_body,
      review_url = excluded.review_url,
      privacy_text = excluded.privacy_text`,
    [
      venueId,
      row.from_name,
      row.from_email,
      row.smtp_host,
      row.smtp_port,
      row.smtp_user,
      row.smtp_password,
      row.confirm_subject,
      row.confirm_body,
      row.day_subject,
      row.day_body,
      row.review_subject,
      row.review_body,
      row.review_url,
      row.privacy_text,
    ],
  );
  return publicMail(row);
}

export function appOrigin(request?: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (request) return new URL(request.url).origin;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://127.0.0.1:3847";
}

function guestCopy(text: string) {
  return text
    .replace(/Confirma tu mesa/gi, "Confirma tu reserva")
    .replace(/\s+y que la mesa te vale/gi, "")
    .replace(/,?\s*mesa\s+[^\n.]*/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.:])/g, "$1");
}

function mailValues(input: {
  venueName: string;
  guestName: string;
  date: string;
  time: string;
  pax: number;
  tables: string;
  confirmUrl: string;
  reviewUrl?: string;
}) {
  return {
    local: input.venueName,
    nombre: input.guestName,
    fecha: formatSpanishDate(input.date),
    hora: normalizeTime(input.time),
    comensales: String(input.pax),
    mesas: input.tables || "por asignar",
    confirmar: input.confirmUrl,
    valorar: input.reviewUrl ?? "",
  };
}

async function deliver(
  mail: MailRow,
  input: {
    to: string;
    subject: string;
    body: string;
    button?: { href: string; label: string };
    values: Record<string, string>;
  },
) {
  const rendered = renderMail({
    body: input.body,
    privacy: fillTemplate(mail.privacy_text || DEFAULT_PRIVACY, input.values),
    button: input.button,
  });
  return sendMail(mail, {
    to: input.to,
    subject: input.subject,
    text: rendered.text,
    html: rendered.html,
  });
}

export type BookingMailResult = {
  sent: boolean;
  skipped: boolean;
  reason?: string;
};

export async function sendBookingEmail(input: {
  venueId: string;
  venueName: string;
  to: string | null;
  guestName: string;
  date: string;
  time: string;
  pax: number;
}): Promise<BookingMailResult> {
  const email = input.to?.trim() ?? "";
  if (!email) return { sent: false, skipped: true };
  const mail = await getMailRow(input.venueId);
  const values = mailValues({
    venueName: input.venueName,
    guestName: input.guestName,
    date: input.date,
    time: input.time,
    pax: input.pax,
    tables: "",
    confirmUrl: "",
    reviewUrl: mail.review_url,
  });
  const sent = await deliver(mail, {
    to: email,
    subject: guestCopy(fillTemplate(mail.confirm_subject || DEFAULT_CONFIRM_SUBJECT, values)),
    body: guestCopy(fillTemplate(mail.confirm_body || DEFAULT_CONFIRM_BODY, values)),
    values,
  });
  if (!sent.sent) {
    console.error("Correo de reserva no enviado", sent.reason);
    return { sent: false, skipped: false, reason: sent.reason };
  }
  return { sent: true, skipped: false };
}

export async function sendTestMail(venueId: string, venueName: string) {
  const mail = await getMailRow(venueId);
  const problem = mailConfigProblem(mail);
  if (problem) return { sent: false as const, reason: problem, to: mail.from_email.trim() };
  const to = mail.from_email.trim();
  const rendered = renderMail({
    body: `Este es un correo de prueba de ${venueName}.\n\nSi lo recibes, el envío de reservas ya funciona.`,
    privacy: mail.privacy_text || DEFAULT_PRIVACY,
  });
  const result = await sendMail(mail, {
    to,
    subject: `Prueba de correo de ${venueName}`,
    text: rendered.text,
    html: rendered.html,
  });
  if (!result.sent) return { sent: false as const, reason: result.reason, to };
  return { sent: true as const, to };
}

export async function getOnlineCutoffs(venueId: string) {
  const rows = await sql<{ day: string | null; night: string | null }>(
    "select online_day_cutoff as day, online_night_cutoff as night from venues where id = $1",
    [venueId],
  );
  return {
    day: rows[0]?.day?.trim() ?? "",
    night: rows[0]?.night?.trim() ?? "",
  };
}

export async function saveOnlineCutoffs(
  venueId: string,
  input: { day?: string; night?: string },
) {
  const clean = (value: string | undefined) => {
    const trimmed = value?.trim() ?? "";
    if (!trimmed) return null;
    if (!/^\d{2}:\d{2}$/.test(trimmed)) {
      throw new Error("La hora límite no es válida");
    }
    return normalizeTime(trimmed).slice(0, 5);
  };
  const day = clean(input.day);
  const night = clean(input.night);
  await sql(
    "update venues set online_day_cutoff = $2, online_night_cutoff = $3 where id = $1",
    [venueId, day, night],
  );
  return { day: day ?? "", night: night ?? "" };
}

export async function openSlotsForDate(venueId: string, date: string, pax: number) {
  const reservations = await getReservationsForDate(date, venueId);
  const blocks = await blockedTableIds(venueId, date);
  const cutoffs = await getOnlineCutoffs(venueId);
  const phoneToday = date === madridToday();
  const nowMinutes = madridClockMinutes();
  const shifts: ServiceShift[] = ["day", "night"];
  const slots: Array<{
    time: string;
    shift: ServiceShift;
    available: boolean;
    reason: "open" | "busy" | "capacity" | "phone";
  }> = [];
  const notices: string[] = [];
  for (const shift of shifts) {
    const floor = await getFloorState(venueId, date, shift);
    const fits = canSeatPax(floor.tables, floor.combinations, pax, blocks.blocked);
    const rule = await shiftForDate(venueId, date, shift);
    if (!rule?.is_open) continue;
    const cutoff = shift === "day" ? cutoffs.day : cutoffs.night;
    const phoneOnly =
      phoneToday && Boolean(cutoff) && nowMinutes >= timeToMinutes(cutoff);
    if (phoneOnly && cutoff) notices.push(phoneOnlyMessage(shift, cutoff));
    for (const time of rule.slots) {
      if (phoneOnly) {
        slots.push({ time, shift, available: false, reason: "phone" });
        continue;
      }
      if (!fits) {
        slots.push({ time, shift, available: false, reason: "capacity" });
        continue;
      }
      const tableIds = assignOnlineTables({
        pax,
        tables: floor.tables,
        combinations: floor.combinations,
        reservations,
        date,
        time,
        blockedIds: blocks.blocked,
      });
      slots.push({
        time,
        shift,
        available: Boolean(tableIds),
        reason: tableIds ? "open" : "busy",
      });
    }
  }
  return { slots, notices };
}

export async function createOnlineReservation(
  input: {
    slug: string;
    date: string;
    time: string;
    guest_name: string;
    phone?: string;
    email: string;
    pax: number;
    notes?: string;
  },
  _origin: string,
) {
  const venue = await venueBySlug(input.slug);
  if (!venue) throw new Error("Ese bar no existe");
  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Escribe un correo válido");
  }
  if (!input.guest_name.trim()) throw new Error("Escribe el nombre");
  if (!input.pax || input.pax < 1 || input.pax > 20) {
    throw new Error("Los comensales tienen que estar entre 1 y 20");
  }
  const time = normalizeTime(input.time);
  const date = input.date.slice(0, 10);
  const shift = shiftForTime(time);
  const rule = await shiftForDate(venue.id, date, shift);
  if (!rule?.is_open || !rule.slots.includes(time)) {
    throw new Error("Esa hora no está abierta para reservar online");
  }
  const cutoffs = await getOnlineCutoffs(venue.id);
  const cutoff = shift === "day" ? cutoffs.day : cutoffs.night;
  if (date === madridToday() && cutoff && madridClockMinutes() >= timeToMinutes(cutoff)) {
    throw new Error(phoneOnlyMessage(shift, cutoff));
  }
  const floor = await getFloorState(venue.id, date, shift);
  const reservations = await getReservationsForDate(date, venue.id);
  const blocks = await blockedTableIds(venue.id, date);
  const tableIds = assignOnlineTables({
    pax: input.pax,
    tables: floor.tables,
    combinations: floor.combinations,
    reservations,
    date,
    time,
    blockedIds: blocks.blocked,
  });
  if (!tableIds) {
    throw new Error("Esa hora ya no está disponible. Elige otra.");
  }
  const token = randomBytes(24).toString("base64url");
  const reservation = await createReservation({
    reservation_date: date,
    reservation_time: time,
    guest_name: input.guest_name,
    phone: input.phone,
    email,
    pax: input.pax,
    notes: input.notes,
    table_ids: tableIds,
    preferred_table_id: tableIds[0],
    venue_id: venue.id,
    source: "online",
    confirm_token: token,
  });
  const mail = await sendBookingEmail({
    venueId: venue.id,
    venueName: venue.name,
    to: email,
    guestName: reservation.guest_name,
    date,
    time,
    pax: reservation.pax,
  });
  const dayMail =
    date === madridToday()
      ? await sendSameDayConfirmEmail(reservation.id, _origin)
      : { sent: false, skipped: true };
  return {
    ok: true as const,
    mailSent: mail.sent,
    confirmMailSent: dayMail.sent,
  };
}

export async function confirmReservationToken(token: string): Promise<{
  ok: boolean;
  venue?: string;
  guest_name?: string;
  date?: string;
  time?: string;
  tables?: string;
}> {
  const rows = await sql<{
    id: string;
    venue_id: string;
    guest_name: string;
    reservation_date: string | Date;
    reservation_time: string;
    status: string;
  }>(
    `update reservations
     set guest_confirmed_at = coalesce(guest_confirmed_at, now())
     where confirm_token = $1
       and status not in ('cancelled', 'no_show')
     returning id, venue_id, guest_name, reservation_date, reservation_time, status`,
    [token],
  );
  const row = rows[0];
  if (!row) return { ok: false };
  const venue = await getVenue(row.venue_id);
  const list = await getReservationsForDate(mapDate(row.reservation_date) ?? "", row.venue_id);
  const reservation = list.find((item) => item.id === row.id);
  return {
    ok: true,
    venue: venue?.name,
    guest_name: row.guest_name,
    date: mapDate(row.reservation_date) ?? undefined,
    time: normalizeTime(String(row.reservation_time)),
    tables: reservation?.table_labels.join("+"),
  };
}

export async function sendDayReminders(origin: string, venueId?: string) {
  const today = madridToday();
  const rows = await sql<{
    id: string;
    venue_id: string;
    guest_name: string;
    email: string;
    reservation_time: string;
    pax: number;
    confirm_token: string | null;
  }>(
    `select id, venue_id, guest_name, email, reservation_time::text as reservation_time, pax, confirm_token
     from reservations
     where reservation_date = $1::date
       and email is not null
       and day_email_sent_at is null
       and guest_confirmed_at is null
       and status = 'confirmed'
       and ($2::uuid is null or venue_id = $2)`,
    [today, venueId ?? null],
  );
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    let token = row.confirm_token;
    if (!token) {
      token = randomBytes(24).toString("base64url");
      await sql("update reservations set confirm_token = $2 where id = $1", [
        row.id,
        token,
      ]);
    }
    const venue = await getVenue(row.venue_id);
    if (!venue) continue;
    const list = await getReservationsForDate(today, row.venue_id);
    const reservation = list.find((item) => item.id === row.id);
    const mail = await getMailRow(row.venue_id);
    const values = mailValues({
      venueName: venue.name,
      guestName: row.guest_name,
      date: today,
      time: row.reservation_time,
      pax: row.pax,
      tables: reservation?.table_labels.join("+") ?? "",
      confirmUrl: `${origin}/reservar/confirmar/${token}`,
    });
    const confirmUrl = `${origin}/reservar/confirmar/${token}`;
    const result = await deliver(mail, {
      to: row.email,
      subject: guestCopy(fillTemplate(mail.day_subject || DEFAULT_DAY_SUBJECT, values)),
      body: guestCopy(fillTemplate(mail.day_body || DEFAULT_DAY_BODY, values)),
      button: { href: confirmUrl, label: "Confirmo la reserva" },
      values,
    });
    if (!result.sent) {
      failed += 1;
      continue;
    }
    await sql("update reservations set day_email_sent_at = now() where id = $1", [
      row.id,
    ]);
    sent += 1;
  }
  return { sent, failed, pending: rows.length };
}

export async function sendSameDayConfirmEmail(
  reservationId: string,
  origin: string,
): Promise<BookingMailResult> {
  const rows = await sql<{
    id: string;
    venue_id: string;
    guest_name: string;
    email: string | null;
    reservation_date: string | Date;
    reservation_time: string;
    pax: number;
    confirm_token: string | null;
    guest_confirmed_at: string | Date | null;
    day_email_sent_at: string | Date | null;
    status: string;
  }>(
    `select id, venue_id, guest_name, email, reservation_date, reservation_time::text as reservation_time,
            pax, confirm_token, guest_confirmed_at, day_email_sent_at, status
     from reservations
     where id = $1`,
    [reservationId],
  );
  const row = rows[0];
  const email = row?.email?.trim() ?? "";
  const date = row ? mapDate(row.reservation_date) : null;
  if (
    !row ||
    !email ||
    date !== madridToday() ||
    row.status !== "confirmed" ||
    row.guest_confirmed_at ||
    row.day_email_sent_at
  ) {
    return { sent: false, skipped: true };
  }
  let token = row.confirm_token;
  if (!token) {
    token = randomBytes(24).toString("base64url");
    await sql("update reservations set confirm_token = $2 where id = $1", [
      row.id,
      token,
    ]);
  }
  const venue = await getVenue(row.venue_id);
  if (!venue) return { sent: false, skipped: true };
  const mail = await getMailRow(row.venue_id);
  const confirmUrl = `${origin}/reservar/confirmar/${token}`;
  const values = mailValues({
    venueName: venue.name,
    guestName: row.guest_name,
    date,
    time: row.reservation_time,
    pax: row.pax,
    tables: "",
    confirmUrl,
  });
  const result = await deliver(mail, {
    to: email,
    subject: guestCopy(fillTemplate(mail.day_subject || DEFAULT_DAY_SUBJECT, values)),
    body: guestCopy(fillTemplate(mail.day_body || DEFAULT_DAY_BODY, values)),
    button: { href: confirmUrl, label: "Confirmo la reserva" },
    values,
  });
  if (!result.sent) {
    console.error("Correo de confirmación del día no enviado", result.reason);
    return { sent: false, skipped: false, reason: result.reason };
  }
  await sql("update reservations set day_email_sent_at = now() where id = $1", [
    row.id,
  ]);
  return { sent: true, skipped: false };
}

export async function sendReviewEmails(
  venueId: string,
  date: string,
  shift?: ServiceShift,
): Promise<{ sent: number; failed: number; pending: number; reason?: string }> {
  const mail = await getMailRow(venueId);
  if (!mail.review_url.trim()) {
    throw new Error("Falta el enlace de Google en la configuración del correo.");
  }
  const venue = await getVenue(venueId);
  if (!venue) throw new Error("Local no encontrado");
  const rows = await sql<{
    id: string;
    guest_name: string;
    email: string;
    reservation_time: string;
    pax: number;
  }>(
    `select id, guest_name, email, reservation_time::text as reservation_time, pax
     from reservations
     where venue_id = $1
       and reservation_date = $2::date
       and email is not null
       and review_email_sent_at is null
       and status not in ('cancelled', 'no_show')`,
    [venueId, date],
  );
  const due = shift
    ? rows.filter((row) => shiftForTime(row.reservation_time) === shift)
    : rows;
  let sent = 0;
  let failed = 0;
  let reason = "";
  for (const row of due) {
    const values = mailValues({
      venueName: venue.name,
      guestName: row.guest_name,
      date,
      time: row.reservation_time,
      pax: row.pax,
      tables: "",
      confirmUrl: "",
      reviewUrl: mail.review_url.trim(),
    });
    const result = await deliver(mail, {
      to: row.email,
      subject: guestCopy(fillTemplate(mail.review_subject || DEFAULT_REVIEW_SUBJECT, values)),
      body: guestCopy(fillTemplate(mail.review_body || DEFAULT_REVIEW_BODY, values)),
      button: { href: mail.review_url.trim(), label: "Valorar en Google" },
      values,
    });
    if (!result.sent) {
      failed += 1;
      if (!reason) reason = result.reason;
      continue;
    }
    await sql("update reservations set review_email_sent_at = now() where id = $1", [
      row.id,
    ]);
    sent += 1;
  }
  return { sent, failed, pending: due.length, reason: reason || undefined };
}

export async function sendReviewEmailForReservation(
  venueId: string,
  reservationId: string,
): Promise<BookingMailResult> {
  const mail = await getMailRow(venueId);
  if (!mail.review_url.trim()) {
    return {
      sent: false,
      skipped: false,
      reason: "Falta el enlace de Google en la configuración del correo.",
    };
  }
  const venue = await getVenue(venueId);
  if (!venue) return { sent: false, skipped: true };
  const rows = await sql<{
    id: string;
    guest_name: string;
    email: string | null;
    reservation_date: string | Date;
    reservation_time: string;
    pax: number;
    status: string;
    review_email_sent_at: string | Date | null;
  }>(
    `select id, guest_name, email, reservation_date, reservation_time::text as reservation_time,
            pax, status, review_email_sent_at
     from reservations
     where id = $1 and venue_id = $2`,
    [reservationId, venueId],
  );
  const row = rows[0];
  const email = row?.email?.trim() ?? "";
  const date = row ? mapDate(row.reservation_date) : null;
  if (!row || !email || !date || row.status !== "completed" || row.review_email_sent_at) {
    return { sent: false, skipped: true };
  }
  const values = mailValues({
    venueName: venue.name,
    guestName: row.guest_name,
    date,
    time: row.reservation_time,
    pax: row.pax,
    tables: "",
    confirmUrl: "",
    reviewUrl: mail.review_url.trim(),
  });
  const result = await deliver(mail, {
    to: email,
    subject: guestCopy(fillTemplate(mail.review_subject || DEFAULT_REVIEW_SUBJECT, values)),
    body: guestCopy(fillTemplate(mail.review_body || DEFAULT_REVIEW_BODY, values)),
    button: { href: mail.review_url.trim(), label: "Valorar en Google" },
    values,
  });
  if (!result.sent) {
    console.error("Correo de valoración no enviado", result.reason);
    return { sent: false, skipped: false, reason: result.reason };
  }
  await sql("update reservations set review_email_sent_at = now() where id = $1", [
    row.id,
  ]);
  return { sent: true, skipped: false };
}
