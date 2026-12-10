import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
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
let remoteReady: Promise<void> | undefined;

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

function getPool(): pg.Pool {
  pool ??= new pg.Pool({
    connectionString: databaseUrl,
    max: isServerless ? 1 : 5,
    idleTimeoutMillis: isServerless ? 1000 : 10000,
    connectionTimeoutMillis: 10000,
    ssl: needsSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined,
  });
  return pool;
}

/** Apply pending SQL migrations on the remote DB (idempotent IF NOT EXISTS). */
async function ensureRemoteSchema(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (
        await client.query<{ name: string }>(
          "select name from schema_migrations",
        )
      ).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      if (done.has(file)) continue;
      const body = await readFile(join("migrations", file), "utf8");
      await client.query("begin");
      try {
        await client.query(body);
        await client.query(
          "insert into schema_migrations (name) values ($1) on conflict do nothing",
          [file],
        );
        await client.query("commit");
        console.info(`db: applied migration ${file}`);
      } catch (error) {
        await client.query("rollback");
        // Already applied manually outside schema_migrations — mark and continue
        const msg = error instanceof Error ? error.message : String(error);
        if (/already exists|duplicate/i.test(msg)) {
          await client.query(
            "insert into schema_migrations (name) values ($1) on conflict do nothing",
            [file],
          );
          console.info(`db: marked ${file} (already applied)`);
          continue;
        }
        throw error;
      }
    }

    // Guarantee default venue even if 002 was applied without the insert
    await client.query(`
      insert into venues (id, name, slug)
      values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'La Liebre', 'harecover')
      on conflict (slug) do nothing
    `);

    // Backfill venue_id if columns exist but rows were left null
    await client.query(`
      do $$
      begin
        if exists (
          select 1 from information_schema.columns
          where table_name = 'rooms' and column_name = 'venue_id'
        ) then
          update rooms
          set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
          where venue_id is null;
          update table_combinations
          set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
          where venue_id is null;
          update reservations
          set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
          where venue_id is null;
        end if;
      end $$;
    `);
  } finally {
    client.release();
  }
}

function ensureRemoteReady(): Promise<void> {
  remoteReady ??= ensureRemoteSchema().catch((error: unknown) => {
    remoteReady = undefined;
    throw error;
  });
  return remoteReady;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    await ensureRemoteReady();
    return (await getPool().query(text, params)).rows as T[];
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
    await db.exec(await readFile(join("migrations", file), "utf8"));
  }
  await seedIfEmpty(db);
  return db;
}

/** Start blank: only ensure the default venue exists. No sample rooms/tables. */
async function seedIfEmpty(db: PGlite) {
  const venues = await db.query<{ count: number }>(
    "select count(*)::int as count from venues",
  );
  if ((venues.rows[0]?.count ?? 0) > 0) return;

  await db.exec(`
    insert into venues (id, name, slug)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'La Liebre', 'harecover')
    on conflict (slug) do nothing;
  `);
}
