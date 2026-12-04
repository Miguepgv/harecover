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

/** Start blank: only ensure the default venue exists. No sample rooms/tables. */
async function seedIfEmpty(db: PGlite) {
  const venues = await db.query<{ count: number }>(
    "select count(*)::int as count from venues",
  );
  if ((venues.rows[0]?.count ?? 0) > 0) return;

  await db.exec(`
    insert into venues (id, name, slug)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Harecover', 'harecover')
    on conflict (slug) do nothing;
  `);
}
