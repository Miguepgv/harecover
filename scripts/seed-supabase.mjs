/**
 * Ensures the default Harecover venue exists. Does not create sample rooms.
 * Usage: DATABASE_URL="..." node scripts/seed-supabase.mjs
 */
import pg from "pg";

const url =
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  process.env.SUPABASE_DB_URL?.trim() ||
  "";

if (!url) {
  console.error("Set DATABASE_URL (Supabase connection string) first.");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: /supabase\.co|sslmode=require/i.test(url)
    ? { rejectUnauthorized: false }
    : undefined,
});

await client.connect();
try {
  await client.query(`
    insert into venues (id, name, slug)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Harecover', 'harecover')
    on conflict (slug) do nothing
  `);
  const { rows } = await client.query(
    "select count(*)::int as count from rooms",
  );
  console.log(
    `seed: venue Harecover ready (${rows[0].count} rooms — blank start is OK)`,
  );
} finally {
  await client.end();
}
