import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

function resolveDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    ""
  );
}

const databaseUrl = resolveDatabaseUrl();
const isServerless = Boolean(process.env.VERCEL);
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;

function needsSsl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("supabase.co") ||
    lower.includes("sslmode=require") ||
    lower.includes("neon.tech") ||
    Boolean(process.env.DATABASE_SSL)
  );
}

export function usingRemoteDatabase(): boolean {
  return databaseUrl !== "";
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: isServerless ? 1 : 5,
      idleTimeoutMillis: isServerless ? 1000 : 10000,
      connectionTimeoutMillis: 10000,
      ssl: needsSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined,
    });
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  await seedIfEmpty(db);
  return db;
}

async function seedIfEmpty(db: PGlite) {
  const rooms = await db.query<{ count: number }>(
    "select count(*)::int as count from rooms",
  );
  if ((rooms.rows[0]?.count ?? 0) > 0) return;

  await db.exec(`
    insert into rooms (id, name, width, height, sort_order, venue_id) values
      ('11111111-1111-1111-1111-111111111101', 'Salón principal', 960, 680, 0, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('11111111-1111-1111-1111-111111111102', 'Terraza', 820, 560, 1, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');

    insert into dining_tables (id, room_id, label, x, y, width, height, seats, shape) values
      ('22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111101', '1', 60, 80, 96, 96, 4, 'round'),
      ('22222222-2222-2222-2222-222222222202', '11111111-1111-1111-1111-111111111101', '2', 200, 80, 96, 96, 4, 'round'),
      ('22222222-2222-2222-2222-222222222203', '11111111-1111-1111-1111-111111111101', '3', 340, 80, 110, 90, 6, 'rect'),
      ('22222222-2222-2222-2222-222222222204', '11111111-1111-1111-1111-111111111101', '4', 520, 80, 110, 90, 6, 'rect'),
      ('22222222-2222-2222-2222-222222222205', '11111111-1111-1111-1111-111111111101', '5', 60, 280, 140, 90, 8, 'rect'),
      ('22222222-2222-2222-2222-222222222206', '11111111-1111-1111-1111-111111111101', '6', 280, 280, 96, 96, 2, 'round'),
      ('22222222-2222-2222-2222-222222222207', '11111111-1111-1111-1111-111111111101', '7', 430, 280, 96, 96, 2, 'round'),
      ('22222222-2222-2222-2222-222222222208', '11111111-1111-1111-1111-111111111102', 'T1', 80, 100, 100, 100, 4, 'round'),
      ('22222222-2222-2222-2222-222222222209', '11111111-1111-1111-1111-111111111102', 'T2', 240, 100, 100, 100, 4, 'round'),
      ('22222222-2222-2222-2222-222222222210', '11111111-1111-1111-1111-111111111102', 'T3', 400, 100, 140, 90, 6, 'rect');

    insert into table_combinations (id, name, min_pax, max_pax, priority, venue_id) values
      ('33333333-3333-3333-3333-333333333301', 'Mesa 1', 1, 4, 10, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333302', 'Mesa 2', 1, 4, 20, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333303', 'Mesa 3', 4, 6, 30, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333304', 'Mesa 4', 4, 6, 40, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333305', 'Mesa 5', 6, 8, 50, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333306', '1+2', 5, 8, 15, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333307', '3+4', 8, 12, 25, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333308', '1+2+3', 9, 14, 5, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333309', 'Terraza T1', 1, 4, 60, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333310', 'Terraza T2', 1, 4, 70, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333311', 'Terraza T3', 4, 6, 80, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('33333333-3333-3333-3333-333333333312', 'Terraza T1+T2', 5, 8, 65, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');

    insert into table_combination_members (combination_id, table_id) values
      ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201'),
      ('33333333-3333-3333-3333-333333333302', '22222222-2222-2222-2222-222222222202'),
      ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222203'),
      ('33333333-3333-3333-3333-333333333304', '22222222-2222-2222-2222-222222222204'),
      ('33333333-3333-3333-3333-333333333305', '22222222-2222-2222-2222-222222222205'),
      ('33333333-3333-3333-3333-333333333306', '22222222-2222-2222-2222-222222222201'),
      ('33333333-3333-3333-3333-333333333306', '22222222-2222-2222-2222-222222222202'),
      ('33333333-3333-3333-3333-333333333307', '22222222-2222-2222-2222-222222222203'),
      ('33333333-3333-3333-3333-333333333307', '22222222-2222-2222-2222-222222222204'),
      ('33333333-3333-3333-3333-333333333308', '22222222-2222-2222-2222-222222222201'),
      ('33333333-3333-3333-3333-333333333308', '22222222-2222-2222-2222-222222222202'),
      ('33333333-3333-3333-3333-333333333308', '22222222-2222-2222-2222-222222222203'),
      ('33333333-3333-3333-3333-333333333309', '22222222-2222-2222-2222-222222222208'),
      ('33333333-3333-3333-3333-333333333310', '22222222-2222-2222-2222-222222222209'),
      ('33333333-3333-3333-3333-333333333311', '22222222-2222-2222-2222-222222222210'),
      ('33333333-3333-3333-3333-333333333312', '22222222-2222-2222-2222-222222222208'),
      ('33333333-3333-3333-3333-333333333312', '22222222-2222-2222-2222-222222222209');
  `);

  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  const date = `${yyyy}-${mm}-${dd}`;

  await db.query(
    `insert into reservations
      (id, reservation_date, reservation_time, guest_name, phone, pax, notes, status, venue_id)
     values
      ('44444444-4444-4444-4444-444444444401', $1, '13:30', 'María López', '612345678', 4, 'Cumpleaños, cerca de ventana si se puede', 'confirmed', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('44444444-4444-4444-4444-444444444402', $1, '14:00', 'Carlos Ruiz', '698765432', 2, null, 'confirmed', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('44444444-4444-4444-4444-444444444403', $1, '21:00', 'Ana Torres', '600112233', 8, 'Grupo oficina', 'confirmed', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'),
      ('44444444-4444-4444-4444-444444444404', $1, '21:30', 'Pedro Gil', null, 6, 'Alergia frutos secos', 'arrived', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1')`,
    [date],
  );

  await db.exec(`
    insert into reservation_tables (reservation_id, table_id) values
      ('44444444-4444-4444-4444-444444444401', '22222222-2222-2222-2222-222222222201'),
      ('44444444-4444-4444-4444-444444444402', '22222222-2222-2222-2222-222222222206'),
      ('44444444-4444-4444-4444-444444444403', '22222222-2222-2222-2222-222222222203'),
      ('44444444-4444-4444-4444-444444444403', '22222222-2222-2222-2222-222222222204'),
      ('44444444-4444-4444-4444-444444444404', '22222222-2222-2222-2222-222222222205');
  `);
}
